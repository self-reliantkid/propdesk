export function DetailList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{i.label}</dt>
          <dd className="mt-0.5 break-words text-sm">{i.value === null || i.value === undefined || i.value === "" ? <span className="text-muted-foreground">—</span> : i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
