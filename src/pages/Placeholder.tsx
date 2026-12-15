export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 max-w-[70ch] text-muted">{text}</p>
    </>
  );
}
