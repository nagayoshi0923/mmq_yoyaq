import { Link } from 'react-router-dom'
import { ScenarioCard } from './ScenarioCard'
import type { ScenarioCardData } from './scenarioCards'
import { TopSection } from './TopSection'
import type { ScenarioMarks } from './useScenarioMarks'

interface CampaignSectionProps {
  cards: ScenarioCardData[]
  /** 見出しの下の一言 */
  lead: string
  /** 「すべて見る ›」の行き先（カタログをカテゴリ「キャンペーン」で絞った一覧） */
  allPath: string
  marks?: ScenarioMarks | null
  onOpen: (card: ScenarioCardData) => void
}

/**
 * キャンペーン（カテゴリ「キャンペーン」の作品。campaign.ts）。新作一覧と同じ作品カードの横スクロール。
 * 0 件なら区画ごと出さない。
 */
export function CampaignSection({ cards, lead, allPath, marks, onOpen }: CampaignSectionProps) {
  if (cards.length === 0) return null
  return (
    <TopSection
      id="campaign"
      title="キャンペーン"
      aside={<Link to={allPath} className="font-medium text-booking-primary hover:underline">すべて見る ›</Link>}
    >
      <p className="-mt-1 mb-2 text-xs text-muted-foreground">{lead}</p>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scroll-row" aria-label="キャンペーン">
        {cards.map((card) => (
          <li key={card.key} className="flex w-[150px] shrink-0 flex-col sm:w-[180px]">
            <ScenarioCard card={card} marks={marks} onOpen={onOpen} className="flex-1" />
          </li>
        ))}
      </ul>
    </TopSection>
  )
}
