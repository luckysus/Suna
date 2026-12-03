use super::*;
use crate::app::steel_desktop::knowledge::vectors::{self, Embedder};

type Texts = Vec<(String, String, String)>;

fn texts(conn: &Connection, library: KnowledgeBaseId) -> Result<Texts, ApiError> {
    let options = faq_options(conn, library)?;
    let mut texts = Vec::new();
    for faq in all(conn, library)?
        .into_iter()
        .filter(|faq| faq.entry.enabled)
    {
        let mut questions = vec![faq.entry.question];
        questions.extend(faq.entry.similar_questions);
        if options.faq_question_mode == FaqQuestionMode::Combined {
            questions = vec![questions.join("\n")];
        }
        let answers = (options.faq_index_mode == FaqIndexMode::QuestionAnswer)
            .then(|| faq.entry.answers.join("\n"));
        for question in questions {
            let text = if let Some(answers) = &answers {
                format!("{question}\n{answers}")
            } else {
                question
            };
            let hash = format!("{:x}", Sha256::digest(text.as_bytes()));
            texts.push((faq.id.clone(), hash, text));
        }
    }
    Ok(texts)
}

pub(in crate::app::steel_desktop::knowledge) fn vector_counts(
    conn: &Connection,
    library: KnowledgeBaseId,
    profile: &str,
) -> Result<(usize, usize), ApiError> {
    let total = texts(conn, library)?.len();
    let indexed = conn.query_row("SELECT count(*) FROM steel_desktop_faq_vectors v JOIN steel_desktop_faq f ON f.id = v.faq_id
        WHERE f.library_id = ?1 AND v.profile = ?2", params![library.to_string(), profile], |row| row.get(0))?;
    Ok((total, indexed))
}

pub(in crate::app::steel_desktop::knowledge) async fn index_vectors(
    chat: &ChatState,
    library: KnowledgeBaseId,
    model: &Embedder,
) -> Result<(), ApiError> {
    let _guard = vectors::INDEX_LOCK.lock().await;
    let missing = {
        let db = chat.lock()?;
        let mut missing = Vec::new();
        let mut exists = db.conn.prepare("SELECT EXISTS(SELECT 1 FROM steel_desktop_faq_vectors WHERE faq_id = ?1 AND input_hash = ?2 AND profile = ?3)")?;
        for (id, hash, text) in texts(&db.conn, library)? {
            if !exists.query_row(params![id, hash, model.profile], |row| {
                row.get::<_, bool>(0)
            })? {
                missing.push((id, hash, text));
            }
        }
        missing
    };
    for batch in missing.chunks(vectors::BATCH) {
        let texts: Vec<_> = batch.iter().map(|(_, _, text)| text.clone()).collect();
        let embeddings = model.embed(&texts).await?;
        let mut db = chat.lock()?;
        let tx = db.conn.transaction()?;
        require_library(&tx, library)?;
        let current = self::texts(&tx, library)?
            .into_iter()
            .map(|(id, hash, _)| (id, hash))
            .collect::<HashSet<_>>();
        for ((id, hash, _), vector) in batch.iter().zip(embeddings) {
            if !current.contains(&(id.clone(), hash.clone())) {
                continue;
            }
            let bytes: Vec<_> = vector.into_iter().flat_map(f32::to_le_bytes).collect();
            tx.execute("INSERT INTO steel_desktop_faq_vectors(faq_id, input_hash, profile, vector)
                SELECT id, ?2, ?3, ?4 FROM steel_desktop_faq WHERE id = ?1 AND library_id = ?5
                ON CONFLICT(faq_id, input_hash) DO UPDATE SET profile = excluded.profile, vector = excluded.vector", params![id, hash, model.profile, bytes, library.to_string()])?;
        }
        tx.commit()?;
    }
    Ok(())
}

pub(super) async fn matching(
    chat: &ChatState,
    library: KnowledgeBaseId,
    query: &str,
    limit: usize,
    threshold: f32,
) -> Result<Vec<Value>, ApiError> {
    let model = Embedder::from_config(vectors::require_model(&chat.lock()?.conn, library)?)?;
    index_vectors(chat, library, &model).await?;
    let query_vector = model
        .embed(&[query.into()])
        .await?
        .pop()
        .ok_or_else(|| ApiError::upstream("缺少查询向量。"))?;
    let conn = &chat.lock()?.conn;
    let mut find = conn.prepare("SELECT vector FROM steel_desktop_faq_vectors WHERE faq_id = ?1 AND input_hash = ?2 AND profile = ?3")?;
    let mut scores: std::collections::HashMap<String, f32> = std::collections::HashMap::new();
    for (id, hash, _) in texts(conn, library)? {
        if let Some(bytes) = find
            .query_row(params![id, hash, model.profile], |row| {
                row.get::<_, Vec<u8>>(0)
            })
            .optional()?
        {
            let score = vectors::similarity(&query_vector, &bytes)?;
            if score >= threshold {
                scores
                    .entry(id)
                    .and_modify(|now| *now = now.max(score))
                    .or_insert(score);
            }
        }
    }
    let query = question_key(query);
    let mut entries: Vec<_> = all(conn, library)?
        .into_iter()
        .filter_map(|faq| {
            let score = scores.get(&faq.id)?;
            (faq.entry.enabled
                && !faq
                    .entry
                    .negative_questions
                    .iter()
                    .any(|value| question_key(value) == query))
            .then_some((*score, faq))
        })
        .collect();
    entries.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.id.cmp(&b.1.id)));
    Ok(entries.into_iter().take(limit).map(|(score, faq)| {
        let content = match faq.entry.answer_strategy { AnswerStrategy::All => faq.entry.answers.join("\n\n"),
            AnswerStrategy::Random => faq.entry.answers[(Uuid::new_v4().as_u128() % faq.entry.answers.len() as u128) as usize].clone() };
        json!({"id": faq.id,"paper_name":faq.entry.question,"content":content,"similarity_score":score,"vector_score":score})
    }).collect())
}
