export function Closed({ title = 'لم يُفتح باب التبرع بعد', text = 'تُعلن الجمعية عن بدء استقبال التبرعات عند اكتمال الترتيبات.' }) {
  return <div className="mock"><main className="mock-card"><h1 className="closed-title">{title}</h1><p>{text}</p></main></div>;
}
