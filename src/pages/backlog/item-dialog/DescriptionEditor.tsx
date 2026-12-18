import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { Bold, ChevronDown, Code, Italic, Link as LinkIcon, List, ListOrdered, Strikethrough, Table, Underline } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import { cn } from '@/lib/utils'
import { animateHeight } from '../../../lib/animate-height.ts'
import { descriptionExtensions, descriptionHtml, editorInput } from './description-editor.ts'

const formatBarKey = 'sprintops.format-bar'

// On by default, and remembered in the browser, as in the notes app.
function useFormatBarVisible() {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(formatBarKey) !== 'false'
    } catch {
      return true
    }
  })

  function toggle() {
    setVisible(!visible)
    try {
      localStorage.setItem(formatBarKey, String(!visible))
    } catch {
      // Storage is unavailable, so the choice lasts until the page reloads.
    }
  }

  return [visible, toggle] as const
}

// A pressed-looking button for a mark or block. A mouse press keeps the focus,
// and so the selection, in the editor.
// Square and muted, tinted while on, as in the notes app's bar.
const toolClass = 'w-7 px-0 text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary'

function FormatToggle({ label, active, onToggle, children }: { label: string; active: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Toggle
      size="sm"
      aria-label={label}
      title={label}
      pressed={active}
      onPressedChange={onToggle}
      onMouseDown={(event) => event.preventDefault()}
      className={toolClass}
    >
      {children}
    </Toggle>
  )
}

// Enter applies the address, and an empty one removes the link.
function LinkButton({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false)
  const [href, setHref] = useState('')

  function apply() {
    const chain = editor.chain().focus().extendMarkRange('link')
    if (href.trim()) chain.setLink({ href: href.trim() }).run()
    else chain.unsetLink().run()
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setHref((editor.getAttributes('link').href as string | undefined) ?? '')
        setOpen(next)
      }}
    >
      <PopoverTrigger render={<Toggle size="sm" aria-label="Link" title="Link" pressed={active} className={toolClass} />}>
        <LinkIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <Input
          autoFocus
          aria-label="Link address"
          placeholder="https://…"
          value={href}
          onChange={(event) => setHref(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              apply()
            }
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

const headingLevels = [1, 2, 3] as const
const headingPreview = { 1: 'text-[0.9375rem]', 2: 'text-[0.8125rem]', 3: 'text-xs' }
const activeItem = 'bg-primary/10 text-primary focus:bg-primary/15 focus:text-primary'

// The notes app's format bar, kept to what Azure DevOps stores.
function FormatBar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      heading: headingLevels.find((level) => editor.isActive('heading', { level })) ?? 0,
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      link: editor.isActive('link'),
    }),
  })

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex h-9 max-w-full items-center gap-0.5 overflow-x-auto rounded-[10px] bg-muted/90 px-1.5 shadow-[0_2px_8px_rgb(0_0_0/0.06)] ring-1 ring-foreground/5"
    >
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label="Text style" className="px-1.5 text-xs font-medium text-muted-foreground" />}>
          {state.heading ? `H${state.heading}` : 'Text'}
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-36">
          <DropdownMenuItem className={cn(!state.heading && activeItem)} onClick={() => editor.chain().focus().setParagraph().run()}>
            Text
          </DropdownMenuItem>
          {headingLevels.map((level) => (
            <DropdownMenuItem
              key={level}
              className={cn(state.heading === level && activeItem)}
              onClick={() => editor.chain().focus().toggleHeading({ level }).run()}
            >
              {/* A preview of the size, as in the notes app. */}
              <span className={cn('w-6 font-semibold', headingPreview[level])}>H{level}</span>
              <span className="text-xs text-muted-foreground">Heading {level}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              aria-label="List"
              className={cn('px-1.5 text-muted-foreground', (state.bulletList || state.orderedList) && 'bg-primary/10 text-primary')}
            />
          }
        >
          {state.orderedList ? <ListOrdered /> : <List />}
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-40">
          <DropdownMenuItem onClick={() => editor.chain().focus().toggleBulletList().run()}>
            <List />
            Bullet list
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => editor.chain().focus().toggleOrderedList().run()}>
            <ListOrdered />
            Numbered list
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Separator orientation="vertical" className="mx-1 my-2.5" />

      <FormatToggle label="Bold" active={state.bold} onToggle={() => editor.chain().focus().toggleBold().run()}>
        <Bold />
      </FormatToggle>
      <FormatToggle label="Italic" active={state.italic} onToggle={() => editor.chain().focus().toggleItalic().run()}>
        <Italic />
      </FormatToggle>
      <FormatToggle label="Underline" active={state.underline} onToggle={() => editor.chain().focus().toggleUnderline().run()}>
        <Underline />
      </FormatToggle>
      <LinkButton editor={editor} active={state.link} />

      <Separator orientation="vertical" className="mx-1 my-2.5" />

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Insert table"
        title="Insert table"
        className="text-muted-foreground"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
      >
        <Table />
      </Button>
    </div>
  )
}

// Shown over a text selection, as in the notes app.
function SelectionMenu({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      code: editor.isActive('code'),
    }),
  })

  return (
    <BubbleMenu editor={editor} className="z-20 flex gap-0.5 rounded-[10px] bg-muted/90 p-1 shadow-[0_2px_8px_rgb(0_0_0/0.06)] ring-1 ring-foreground/5">
      <FormatToggle label="Bold" active={state.bold} onToggle={() => editor.chain().focus().toggleBold().run()}>
        <Bold />
      </FormatToggle>
      <FormatToggle label="Italic" active={state.italic} onToggle={() => editor.chain().focus().toggleItalic().run()}>
        <Italic />
      </FormatToggle>
      <FormatToggle label="Strikethrough" active={state.strike} onToggle={() => editor.chain().focus().toggleStrike().run()}>
        <Strikethrough />
      </FormatToggle>
      <FormatToggle label="Code" active={state.code} onToggle={() => editor.chain().focus().toggleCode().run()}>
        <Code />
      </FormatToggle>
    </BubbleMenu>
  )
}

export interface DescriptionEditorProps {
  html: string | undefined
  loadAttachment: (url: string) => Promise<Blob>
  // Where the description was clicked, for the caret. Without it the caret goes to the end.
  caret?: { x: number; y: number }
  // The description's height as shown, for the editor to grow from as it opens.
  growFrom?: number
  saving: boolean
  // Shown above the buttons, such as a conflict with an edit in Azure DevOps.
  notice?: ReactNode
  // Undefined clears the description. Not called when nothing changed: that cancels.
  onSave: (html: string | undefined) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

export default function DescriptionEditor({ html, loadAttachment, caret, growFrom, saving, notice, onSave, onCancel, onDirtyChange }: DescriptionEditorProps) {
  const [formatBarVisible, toggleFormatBar] = useFormatBarVisible()

  const editor = useEditor({
    extensions: descriptionExtensions({ loadAttachment, placeholder: 'Add a description…' }),
    content: editorInput(html ?? ''),
    // The CSP blocks Tiptap's <style> tag; src/index.css has what it needs.
    injectCSS: false,
    editorProps: {
      attributes: { class: 'rich-text min-h-40', 'aria-label': 'Description' },
      transformPastedHTML: editorInput,
    },
  })

  // Layout effects: they run after `EditorContent` has put the text in the page, and
  // before the first paint. Tiptap's `onMount` fires earlier, in a detached element.

  // The caret goes where the text was clicked, so a word can be fixed in place. The
  // editor's text sits where the description's was, so the same point finds it.
  // Read once: the click belongs to the opening.
  const [openingCaret] = useState(caret)
  useLayoutEffect(() => {
    const position = openingCaret && editor.view.posAtCoords({ left: openingCaret.x, top: openingCaret.y })
    editor.commands.focus(position ? position.pos : 'end')
  }, [editor, openingCaret])

  // The editor opens at the description's height and grows to its own.
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (rootRef.current && growFrom !== undefined) return animateHeight(rootRef.current, growFrom)
  }, [growFrom])

  // The B I U toggle sits over the text, so it steps aside while you type and
  // comes back after a pause or when the mouse moves, as in the notes app.
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onUpdate = () => {
      setTyping(true)
      clearTimeout(timer)
      timer = setTimeout(() => setTyping(false), 1500)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
      clearTimeout(timer)
    }
  }, [editor])

  // The text as the editor opened, to compare with.
  const [initial] = useState(() => editor.state.doc)
  const dirty = useEditorState({ editor, selector: ({ editor }) => !editor.state.doc.eq(initial) })

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])

  function save() {
    if (saving) return
    if (editor.state.doc.eq(initial)) onCancel()
    else onSave(descriptionHtml(editor))
  }

  return (
    <div ref={rootRef}>
      {/* Escape leaves the editor without closing the dialog, and Ctrl/Cmd+Enter saves. */}
      <div
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onCancel()
          } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            save()
          }
        }}
        onMouseMove={() => setTyping(false)}
        className="relative -mx-2 rounded-md px-2 pt-1 ring-1 ring-border focus-within:ring-2 focus-within:ring-ring"
      >
        {/* Positioned, for the selection menu that Tiptap places inside it. */}
        <EditorContent editor={editor} className="relative" />
        <SelectionMenu editor={editor} />

        <Button
          variant="ghost"
          size="sm"
          aria-label={formatBarVisible ? 'Hide formatting' : 'Show formatting'}
          aria-pressed={formatBarVisible}
          title="Formatting"
          onClick={toggleFormatBar}
          className={cn('absolute top-1 right-1 z-10 gap-px bg-popover font-normal text-muted-foreground', typing && 'invisible')}
        >
          <span className="font-bold">B</span>
          <span className="font-serif italic">I</span>
          <span className="underline underline-offset-2">U</span>
        </Button>

        {/* Floats at the bottom of the field, and stays in view while a long description scrolls.
            Its room is always kept, so the field keeps its size, and hiding slides it down out
            of sight, as in the notes app. `overflow-clip` hides it without breaking `sticky`. */}
        <div className="pointer-events-none sticky bottom-0 z-10 flex justify-center overflow-clip py-3">
          <div
            inert={!formatBarVisible}
            className={cn(
              'max-w-full transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
              formatBarVisible ? 'pointer-events-auto' : 'translate-y-[calc(100%+0.75rem)] opacity-0',
            )}
          >
            <FormatBar editor={editor} />
          </div>
        </div>
      </div>

      {notice}

      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" size="sm" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  )
}
