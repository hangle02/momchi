/** Khung tạm cho màn hình chưa làm — ghi rõ spec Kiro nào phụ trách. */
export default function Placeholder({ spec, todo }: { spec: string; todo: string[] }) {
  return (
    <div className="rounded-xl border border-dashed border-brand/40 bg-brand-soft/40 p-4 text-sm">
      <p className="font-medium">
        Đang xây dựng — spec: <code>.kiro/specs/{spec}</code>
      </p>
      <ul className="mt-2 list-disc pl-5 text-muted">
        {todo.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
