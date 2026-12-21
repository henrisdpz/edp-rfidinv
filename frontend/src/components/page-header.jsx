export default function PageHeader({ context, title, children, listing = false }) {
  return (
    <header className={listing ? 'inventory-header inventory-titlebar' : 'inventory-header'}>
      <div><p className="eyebrow">{context}</p><h1>{title}</h1></div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}
