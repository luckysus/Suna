pub(super) fn highlight_plain(text: &str, query: &str) -> String {
    match text.find(query) {
        Some(start) => {
            let end = start + query.len();
            format!(
                "{}<mark>{}</mark>{}",
                escape_html(&text[..start]),
                escape_html(&text[start..end]),
                escape_html(&text[end..])
            )
        }
        None => escape_html(text),
    }
}

pub(super) fn render_snippet(value: &str) -> String {
    let mut rendered = String::new();
    for character in value.chars() {
        match character {
            '\u{1}' => rendered.push_str("<mark>"),
            '\u{2}' => rendered.push_str("</mark>"),
            '&' => rendered.push_str("&amp;"),
            '<' => rendered.push_str("&lt;"),
            '>' => rendered.push_str("&gt;"),
            '"' => rendered.push_str("&quot;"),
            '\'' => rendered.push_str("&#39;"),
            _ => rendered.push(character),
        }
    }
    rendered
}

fn escape_html(value: &str) -> String {
    let mut escaped = String::new();
    for character in value.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(character),
        }
    }
    escaped
}
