import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, X } from 'lucide-react';

export function StoryDialog({
  title,
  children,
  close,
  blocked = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  blocked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const target = ref.current!;
    target.showModal();
    return () => target.close();
  }, []);
  return (
    <dialog
      className="story-dialog"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!blocked) close();
      }}
    >
      <button className="story-x" aria-label="关闭窗口" onClick={close} disabled={blocked}>
        <X size={18} />
      </button>
      {children}
    </dialog>
  );
}

export function CopyCode({ text, label = '复制挑战码' }: { text: string; label?: string }) {
  const [result, set] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    set('');
  }, [text]);
  useEffect(() => {
    if (result === 'manual') field.current?.select();
  }, [result]);
  return (
    <div className="copy-code">
      <button
        className="story-button ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set('copied');
          } catch {
            set('manual');
          }
        }}
      >
        {result === 'copied' ? <Check size={15} /> : <Copy size={15} />}
        {result === 'copied' ? '已复制' : label}
      </button>
      {result === 'manual' && (
        <textarea ref={field} aria-label="请手动复制" readOnly value={text} />
      )}
    </div>
  );
}
