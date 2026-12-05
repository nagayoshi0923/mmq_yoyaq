import { describe, expect, it } from 'vitest'
import { commonPrivateCancelTerms, privateCancelNoticeText, privateCancelTermsOf } from './privateCancelNotice'

const policy = (deadline: number | null, fees: Array<{ hours_before: number; fee_percentage: number }>) => ({
  private_cancellation_deadline_hours: deadline,
  private_cancellation_fees: fees,
}) as never

describe('貸切の取消の案内（点検 35・#1067）', () => {
  it('店舗の規定の数字で案内する', () => {
    const text = privateCancelNoticeText(privateCancelTermsOf(policy(720, [{ hours_before: 168, fee_percentage: 50 }, { hours_before: 72, fee_percentage: 100 }])))
    expect(text).toContain('マイページから取り消せるのは公演の30日前まで')
    expect(text).toContain('店舗へご連絡ください')
    expect(text).toContain('7日前からはキャンセル料がかかります')
  })

  it('独自の規定（14日前まで・3日前から料金）はその数字になる', () => {
    const text = privateCancelNoticeText(privateCancelTermsOf(policy(336, [{ hours_before: 72, fee_percentage: 100 }])))
    expect(text).toContain('公演の14日前まで')
    expect(text).toContain('3日前からはキャンセル料がかかります')
  })

  it('店舗ごとに違う・分からないときは数字を出さない', () => {
    const differ = commonPrivateCancelTerms([policy(720, []), policy(336, [])])
    expect(differ).toBeNull()
    const text = privateCancelNoticeText(differ)
    expect(text).not.toMatch(/\d+日前/)
    expect(text).toContain('キャンセルポリシー')
  })
})
