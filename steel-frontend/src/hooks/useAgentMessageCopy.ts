import { useCallback, type Dispatch, type SetStateAction } from "react";

export function useAgentMessageCopy(setCopied: Dispatch<SetStateAction<number | null>>) {
  return useCallback(async (content: string, index: number) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = content;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        try {textarea.select(); document.execCommand("copy");} finally {textarea.remove();}
      }
      setCopied(index);
      window.setTimeout(() => setCopied(current => current === index ? null : current), 1400);
    } catch (error) {
      console.warn("复制消息失败", error);
    }
  }, [setCopied]);
}
