import { nestItems, parseBlocks, type TreeItem } from '../lib/richText'

function Items({ items }: { items: TreeItem[] }) {
  return <ul>{items.map((item, index) => <li key={index}>{item.text}{item.children.length > 0 && <Items items={item.children} />}</li>)}</ul>
}

// Version text with its bullets shown as real lists.
export function FormattedText({ text, className = 'version-text' }: { text: string; className?: string }) {
  return <div className={`formatted-text ${className}`}>{parseBlocks(text).map((block, index) => block.type === 'list'
    ? <Items key={index} items={nestItems(block.items)} />
    : <p key={index}>{block.text}</p>)}</div>
}
