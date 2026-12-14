import { useEffect, useRef } from 'react'
import { MessageContent, type MessageContentProps } from './MessageContent'
export function MessageDetail(props: MessageContentProps) {
  const { onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    const element = dialog.current
    element?.showModal()
    return () => {
      element?.close()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className="message-dialog"
      onCancel={onClose}
      aria-labelledby="detail-title"
    >
      <MessageContent {...props} />
    </dialog>
  )
}
