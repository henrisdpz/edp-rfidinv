import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export const searchKey = value => String(value ?? '').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();

export default function SearchSelect({ label, value, options, onChange, emptyLabel = 'Selecione',
  required = false, disabled = false, onSearch, loading = false, error = '',
  floating = false, allowCustom = false, maxLength }) {
  const listId = useId();
  const input = useRef(null);
  const popup = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const selection = options.find(option => option.value === value);
  const choices = required ? options : [{ value: null, label: emptyLabel }, ...options];
  const term = searchKey(query);
  const matches = choices.filter(option => searchKey(option.label).includes(term) ||
    (option.searchText && searchKey(option.searchText).includes(term)));
  if (allowCustom && query.trim() && !options.some(option => option.value === query.trim())) {
    matches.push({ value: query.trim(), label: 'Usar “' + query.trim() + '”' });
  }
  const expanded = open && !disabled;
  const activeIndex = Math.min(active, matches.length - 1);

  useLayoutEffect(() => {
    if (!floating || !expanded) return;
    const panel = popup.current;
    const position = () => {
      const area = input.current.getBoundingClientRect();
      const width = Math.min(Math.max(area.width, 190), window.innerWidth - 16);
      const spaceBelow = window.innerHeight - area.bottom;
      const above = spaceBelow < 200 && area.top > spaceBelow;
      panel.style.left = Math.max(8, Math.min(area.left, window.innerWidth - width - 8)) + 'px';
      panel.style.width = width + 'px';
      panel.style.top = above ? 'auto' : area.bottom + 4 + 'px';
      panel.style.bottom = above ? window.innerHeight - area.top + 4 + 'px' : 'auto';
      panel.style.maxHeight = Math.max(24, (above ? area.top : spaceBelow) - 12) + 'px';
    };
    position();
    panel.showPopover();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (panel.matches(':popover-open')) panel.hidePopover();
    };
  }, [floating, expanded]);

  function begin() {
    if (open || disabled) return;
    setOpen(true);
    setQuery(allowCustom ? value ?? '' : '');
    setActive(0);
    onSearch?.('');
  }

  function choose(option) {
    onChange(option.value);
    setOpen(false);
  }

  return <div className="search-select" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <div className="search-select-field">
      <input ref={input} type="text" role="combobox" autoComplete="off" aria-label={label}
        aria-autocomplete="list" aria-expanded={expanded} aria-controls={listId}
        aria-activedescendant={expanded && activeIndex >= 0 ? listId + '-' + activeIndex : undefined}
        aria-required={required} required={required && value == null} disabled={disabled} maxLength={maxLength}
        placeholder={selection?.label ?? (value == null ? emptyLabel : '#' + value)}
        value={expanded ? query : selection?.label ?? (allowCustom ? value ?? '' : value == null ? '' : '#' + value)}
        onInvalid={event => event.target.setCustomValidity('Selecione uma opção da lista.')}
        onFocus={event => { event.target.setCustomValidity(''); begin(); }}
        onClick={begin}
        onChange={event => {
          setOpen(true);
          setQuery(event.target.value);
          setActive(0);
          if (allowCustom) onChange(event.target.value || null);
          onSearch?.(event.target.value);
          event.target.setCustomValidity(required && value == null ? 'Selecione uma opção da lista.' : '');
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!expanded) begin();
            else if (matches.length) {
              const next = (activeIndex + matches.length + (event.key === 'ArrowDown' ? 1 : -1)) % matches.length;
              setActive(next);
              document.getElementById(listId + '-' + next)?.scrollIntoView({ block: 'nearest' });
            }
          } else if (event.key === 'Enter' && expanded) {
            event.preventDefault();
            if (activeIndex >= 0) {
              event.currentTarget.setCustomValidity('');
              choose(matches[activeIndex]);
            }
          } else if (event.key === 'Escape' && expanded) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }} />
      <button type="button" tabIndex={-1} aria-label={'Abrir opções de ' + label} disabled={disabled}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          if (expanded) setOpen(false);
          else { input.current.focus(); begin(); }
        }}><ChevronDown aria-hidden="true" /></button>
    </div>
    {expanded && <div className="search-select-popup" ref={popup} popover={floating ? 'manual' : undefined}>
      <ul id={listId} role="listbox" aria-label={'Opções de ' + label}>
        {matches.map((option, index) => <li key={option.value ?? 'empty'} id={listId + '-' + index}
          role="option" aria-selected={option.value === value} className={index === activeIndex ? 'highlighted' : undefined}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            input.current.setCustomValidity('');
            choose(option);
          }}>{option.label}</li>)}
      </ul>
      {loading ? <p role="status">Carregando opções…</p>
        : error ? <p role="status">{error}</p> : !matches.length && <p role="status">Nenhuma opção encontrada.</p>}
    </div>}
  </div>;
}
