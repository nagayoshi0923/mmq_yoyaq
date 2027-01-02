/** 作品ページなど、店の公開の状態を持っていない画面で、承認前・公開停止の帯を出す（2027-01-03） */
import { useQuery } from '@tanstack/react-query'
import { getOrganizationBySlug } from '@/lib/organization'
import { UnreviewedSiteNotice } from './UnreviewedSiteNotice'

/** 店の slug から公開の状態を読んで帯を出す（作品ページなど、状態を持っていない画面用） */
export function OrgUnreviewedSiteNotice({ organizationSlug, forStaff }: { organizationSlug?: string | null; forStaff: boolean }) {
  const { data: status } = useQuery({
    queryKey: ['org-booking-site-status', organizationSlug],
    queryFn: async () => (await getOrganizationBySlug(organizationSlug as string))?.booking_site_status ?? null,
    enabled: !!organizationSlug,
    staleTime: 5 * 60 * 1000,
  })
  return <UnreviewedSiteNotice status={status} forStaff={forStaff} />
}
