type UserMessageProps = {
  content: string;
};

export function UserMessage({ content }: UserMessageProps) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-line/80 bg-sage/80 px-4 py-2.5 text-[14.5px] leading-relaxed text-graphite">
        {content}
      </div>
    </div>
  );
}
