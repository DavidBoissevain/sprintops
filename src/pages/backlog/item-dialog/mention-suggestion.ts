import { Extension, type Editor } from '@tiptap/react'
import { exitSuggestion, Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import { firstNameFirst } from '../../../lib/presentation.ts'
import { matchPeople, mentionValue, type MentionPerson } from './mentions.ts'

// The open list of people, for `MentionList` to show.
export interface MentionSuggestion {
  people: MentionPerson[]
  active: number
  // Where the typed "@" is, to place the list at.
  anchor: { getBoundingClientRect: () => DOMRect; contextElement: Element }
  setActive: (index: number) => void
  pick: (person: MentionPerson) => void
}

// An option's element id, for `aria-activedescendant`.
export const mentionOptionId = (listId: string, index: number) => `${listId}-${index}`

// Puts the mention in place of the typed "@name", with a space after it.
export function insertMention(editor: Editor, range: { from: number; to: number }, person: MentionPerson) {
  const mention = {
    type: 'text',
    text: `@${firstNameFirst(person.displayName)}`,
    marks: [{ type: 'vssMention', attrs: { mention: mentionValue(person) } }],
  }
  editor.chain().focus().insertContentAt(range, [mention, { type: 'text', text: ' ' }]).run()
}

// Opens a list of people on "@", through Tiptap's own suggestion plugin. The keys
// are handled here, as the focus stays in the editor. `onChange` gets the list, or
// undefined when it closes.
export function createMentionSuggestion(onChange: (suggestion: MentionSuggestion | undefined) => void) {
  let everyone: MentionPerson[] = []
  let current: MentionSuggestion | undefined
  let query: string | undefined
  let escape: KeyboardEvent | undefined

  function show(next: MentionSuggestion | undefined) {
    current = next
    onChange(next)
  }
  const setActive = (active: number) => current && active !== current.active && show({ ...current, active })

  function open({ editor, clientRect, command, query: typed }: SuggestionProps<MentionPerson, MentionPerson>) {
    const active = typed === query ? (current?.active ?? 0) : 0
    query = typed
    let rect = new DOMRect()
    show({
      people: matchPeople(everyone, typed),
      active,
      // The last place is kept for when the "@" is gone but the list isn't yet.
      anchor: { getBoundingClientRect: () => (rect = clientRect?.() ?? rect), contextElement: editor.view.dom },
      setActive,
      pick: command,
    })
  }

  const extension = Extension.create({
    name: 'mentionSuggestion',
    // Before the keymaps, so Enter and Tab pick instead of editing the text.
    priority: 1200,

    addProseMirrorPlugins() {
      return [
        Suggestion<MentionPerson, MentionPerson>({
          editor: this.editor,
          allowSpaces: true,
          allowedPrefixes: [' ', '\u00a0', '('],
          allow: ({ state, range }) => {
            const { vssMention } = state.schema.marks
            const typed = state.doc.textBetween(range.from + 1, range.to)
            return (
              !state.doc.resolve(range.from).parent.type.spec.code &&
              // The caret at the end of a mention already there.
              !state.doc.rangeHasMark(range.from, range.to, vssMention) &&
              // Once a space follows something that isn't a name, it isn't a mention.
              (!typed.includes(' ') || matchPeople(everyone, typed).length > 0)
            )
          },
          command: ({ editor, range, props }) => insertMention(editor, range, props),
          render: () => ({
            onStart: open,
            onUpdate: open,
            onExit: () => {
              query = undefined
              show(undefined)
            },
            onKeyDown: ({ event }) => {
              // The plugin closes the list itself; the dialog asks `tookEscape`.
              if (event.key === 'Escape') escape = event
              if (!current?.people.length || event.ctrlKey || event.metaKey || event.shiftKey) return false
              const { people, active, pick } = current
              if (event.key === 'ArrowDown') setActive((active + 1) % people.length)
              else if (event.key === 'ArrowUp') setActive((active - 1 + people.length) % people.length)
              else if (event.key === 'Enter' || event.key === 'Tab') pick(people[active])
              else return false
              return true
            },
          }),
        }),
      ]
    },

    // The list would stay open over the rest of the dialog.
    onBlur() {
      if (current) exitSuggestion(this.editor.view)
    },
  })

  return {
    extension,
    // Who can be mentioned. Can change while the editor is open, as the comments load.
    setPeople: (people: MentionPerson[]) => {
      everyone = people
    },
    // Whether this Escape closed the list, and so shouldn't close the editor too.
    tookEscape: (event: KeyboardEvent) => event === escape,
  }
}
