import AgentAnswerRenderer from "../components/agent/AgentAnswerRenderer";
import AgentChatPanel from "../components/agent/AgentChatPanel";

type AgentPageProps = Record<string, any>;

export default function AgentPage(props: AgentPageProps) {
  const {
    isAgentMode,
    isCoilMatchMode,
    agentMessagesRef,
    agentMessagesEndRef,
    agentIsFollowingLatest,
    followAgentMessagesToLatest,
    pauseAgentMessagesFollowing,
    agentMessages,
    agentLoading,
    agentStreaming,
    agentError,
    agentProgress,
    agentResponse,
    agentSessionId,
    query,
    editingAgentMessageIndex,
    editingAgentMessageText,
    copiedAgentMessageIndex,
    agentModelMenuOpen,
    availableChatModels,
    currentChatModelName,
    currentChatModelId,
    activeModelDisplayName,
    setQuery,
    setEditingAgentMessageText,
    setAgentModelMenuOpen,
    cancelEditAgentMessage,
    submitEditedAgentMessage,
    copyAgentMessage,
    beginEditAgentMessage,
    forkAgentConversation,
    handleOpenOptimizer,
    handleAgentFeedback,
    confirmAgentAction,
    handleAgentSubmit,
    stopAgentRun,
    switchAgentModel,
    webSearchEnabled,
    toggleWebSearch,
    agentAttachmentController,
  } = props;

  if (!isAgentMode || isCoilMatchMode) return null;

  return (
    <AgentChatPanel
      historyLoading={props.agentSessionLoading}
      chatMode={props.agentChatMode}
      onSelectChatMode={props.selectAgentChatMode}
      memberState={props.memberState}
      selectedMemberId={props.selectedMemberId}
      onSelectMember={props.selectMember}
      messagesRef={agentMessagesRef}
      messagesEndRef={agentMessagesEndRef}
      isFollowingLatest={agentIsFollowingLatest}
      onFollowLatest={followAgentMessagesToLatest}
      onPauseFollowLatest={pauseAgentMessagesFollowing}
      messages={agentMessages}
      loading={agentLoading}
      streaming={agentStreaming}
      error={agentError}
      progress={agentProgress}
      response={agentResponse}
      sessionId={agentSessionId}
      query={query}
      editingMessageIndex={editingAgentMessageIndex}
      editingMessageText={editingAgentMessageText}
      copiedMessageIndex={copiedAgentMessageIndex}
      modelMenuOpen={agentModelMenuOpen}
      availableChatModels={availableChatModels}
      currentChatModelName={currentChatModelName}
      currentChatModelId={currentChatModelId}
      activeModelDisplayName={activeModelDisplayName}
      setQuery={setQuery}
      setEditingMessageText={setEditingAgentMessageText}
      setModelMenuOpen={setAgentModelMenuOpen}
      onCancelEdit={cancelEditAgentMessage}
      onSubmitEditedMessage={() => void submitEditedAgentMessage()}
      onCopyMessage={(content, index) => void copyAgentMessage(content, index)}
      onBeginEditMessage={beginEditAgentMessage}
      onForkMessage={(index) => void forkAgentConversation(index)}
      onOpenOptimizer={handleOpenOptimizer}
      onFeedback={(messageIndex, rating, reason, messageId, traceId) => handleAgentFeedback(messageIndex, rating, reason, messageId, traceId)}
      onConfirmAction={confirmAgentAction}
      onSubmit={handleAgentSubmit}
      onStop={() => void stopAgentRun()}
      stopping={props.agentStopping}
      onSwitchModel={(modelId) => void switchAgentModel(modelId)}
      webSearchEnabled={Boolean(webSearchEnabled)}
      onToggleWebSearch={() => toggleWebSearch?.()}
      attachmentController={agentAttachmentController}
      workerContinuation={props.workerContinuation}
      onClearWorkerContinuation={props.clearWorkerContinuation}
      teamMessageSending={props.teamMessageSending}
      teamMessageNotice={props.teamMessageNotice}
      teamMessagesEnabled={props.teamMessagesEnabled}
      queuedTurns={props.queuedTurns}
      queueSending={props.queueSending}
      queueActingId={props.queueActingId}
      onSteerQueuedTurn={props.steerQueuedTurn}
      onEditQueuedTurn={props.editQueuedTurn}
      onOpenQueuedSideChat={props.openQueuedSideChat}
      sideChatContext={props.sideChatContext}
      onCancelQueuedTurn={props.cancelQueuedTurn}
       renderAnswer={(message, streaming, instructions, renderInstruction) => <AgentAnswerRenderer message={message} streaming={streaming} sessionId={agentSessionId} instructions={instructions} renderInstruction={renderInstruction} />}
    />
  );
}
