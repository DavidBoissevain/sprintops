import { useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { Sprint } from '../../lib/sprint-dates.ts'
import { dayAtX, xOfDay, type Grid } from './plan-layout.ts'
import type { Milestone } from './plan-milestones.ts'
import type { Milestones } from './use-milestones.ts'
import { autoScroll, type StartDrag } from './use-pointer-drag.ts'

interface MilestoneDragOptions {
  milestones: Milestones
  grid: Grid
  sprints: Sprint[]
  scroller: RefObject<HTMLDivElement | null>
  startDrag: StartDrag
}

// The milestones in the sprints shown, where to draw them, and moving, editing
// and removing them.
export function useMilestoneDrag({ milestones, grid, sprints, scroller, startDrag }: MilestoneDragOptions) {
  // A milestone being dragged, by its index, and the day it would land on.
  const [movingMilestone, setMovingMilestone] = useState<{
    index: number
    day: number
    x: number
    y: number
  }>()

  const inWindow = (day: number) => sprints.length > 0 && day >= sprints[0].start && day <= (sprints.at(-1)?.end ?? 0)
  const middleOf = (day: number) => xOfDay(grid, day) + (xOfDay(grid, day + 1) - xOfDay(grid, day)) / 2
  const shownMilestones = milestones.milestones
    .map((milestone, index) => ({
      ...milestone,
      index,
      day: movingMilestone?.index === index ? movingMilestone.day : milestone.day,
    }))
    .filter((milestone) => inWindow(milestone.day))

  function saveMilestone(index: number | undefined, milestone: Milestone) {
    const list = milestones.milestones
    milestones.save(index === undefined ? [...list, milestone] : list.map((old, position) => (position === index ? milestone : old)))
  }

  function deleteMilestone(index: number) {
    milestones.save(milestones.milestones.filter((_, position) => position !== index))
  }

  // Drag a flag to move the milestone, by days. It is edited from its right-click menu only.
  function dragMilestone(event: ReactPointerEvent, index: number) {
    const element = scroller.current
    const original = milestones.milestones[index]
    if (!element || !original) return
    const start = {
      x: event.clientX,
      left: element.scrollLeft,
      at: xOfDay(grid, original.day),
    }
    let day = original.day
    startDrag(event, {
      move(pointer) {
        autoScroll(element, pointer)
        day = Math.min(dayAtX(grid, start.at + pointer.clientX - start.x + element.scrollLeft - start.left), sprints.at(-1)?.end ?? day)
        setMovingMilestone({
          index,
          day,
          x: pointer.clientX,
          y: pointer.clientY,
        })
      },
      end() {
        setMovingMilestone(undefined)
        if (day !== original.day) saveMilestone(index, { ...original, day })
      },
      cancel: () => setMovingMilestone(undefined),
    })
  }

  return { movingMilestone, shownMilestones, middleOf, saveMilestone, deleteMilestone, dragMilestone }
}

export type ShownMilestone = ReturnType<typeof useMilestoneDrag>['shownMilestones'][number]
