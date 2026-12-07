import {useCallback} from 'react'
import {useModal} from './useModal'
import {CalendarPageModalContent} from '@/components/CalendarPageModal'
import type {CalendarPageRequest} from '@/services/CalendarPageService'

export function useCalendarPageModal() {
  const {openModal} = useModal()
  return useCallback((request: CalendarPageRequest) => openModal({
    size: 'lg',
    // Keep the preview height stable; its form scrolls above a separate footer.
    className: 'h-[min(28rem,calc(100dvh-7rem))] flex-initial',
    content: controls => <CalendarPageModalContent request={request} controls={controls} />,
  }), [openModal])
}
