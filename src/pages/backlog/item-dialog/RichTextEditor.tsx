import { useQueryClient } from '@tanstack/react-query'
import { NodeSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { AtSign, Bold, ChevronDown, Code, ImagePlus, Italic, Link as LinkIcon, List, ListOrdered, Strikethrough, Table, Underline } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import { cn } from '@/lib/utils'
import type { AzureDevOpsClient } from '../../../lib/azure-devops.ts'
import { toasts } from '../../../lib/toasts.ts'
import { attachmentFileKey, refusalOf } from './attachments.ts'
import { editorButtonsRoom, formatBarRoom } from './DialogParts.tsx'
import { FormatToggle, toolClass } from './FormatToggle.tsx'
import { HeightGrabber } from './HeightGrabber.tsx'
import { caretAfter, changeImage, dropPlace, imagesIn, imageSlice, insertImages, removeImage, selectedImage, type NewImage, type TextImage } from './image-edits.ts'
import { createImageUploads, isImageType } from './image-uploads.ts'
import { ImageMenu, ImageTools, mediumWidth, type ImageActions } from './ImageTools.tsx'
import { ImageViewer } from './ImageViewer.tsx'
import { createMentionSuggestion, mentionOptionId, type MentionSuggestion } from './mention-suggestion.ts'
import { MentionList } from './MentionList.tsx'
import type { MentionPerson } from './mentions.ts'
import { editorExtensions, editorHtml, editorInput, hasContent, pastedInput } from './rich-text-editor.ts'
import { loadTextImage, toViewerImages, useCachedImages } from './text-images.ts'
import { holdsImage, useImageDrop, type ImageDrop } from './use-image-drop.ts'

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

// Types an "@", which opens the list of people. With a space first if it would stick to a word.
function startMention(editor: Editor) {
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      const before = tr.selection.$from.nodeBefore
      tr.insertText(before && !/\s$/.test(before.text ?? ' ') ? ' @' : '@')
      return true
    })
    .run()
}

// The notes app's format bar, kept to what Azure DevOps stores, with mentions. `imageTools`
// takes its place while an image is selected.
function FormatBar({ editor, imageTools, onAddImage }: { editor: Editor; imageTools: ReactNode; onAddImage: () => void }) {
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

  const className = 'no-scrollbar flex h-9 max-w-full items-center overflow-x-auto @[18rem]:gap-0.5 rounded-[10px] bg-muted/90 px-1.5 shadow-[0_2px_8px_rgb(0_0_0/0.06)] ring-1 ring-foreground/5'
  if (imageTools) {
    return (
      <div role="toolbar" aria-label="Image" className={className}>
        {imageTools}
      </div>
    )
  }

  return (
    <div role="toolbar" aria-label="Formatting" className={className}>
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

      {/* In a narrow field these go: an "@" can be typed, an image pasted, and a table made in a wider window. */}
      <Separator orientation="vertical" className="mx-1 my-2.5 hidden @[18rem]:block" />

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Mention someone"
        title="Mention someone"
        className="hidden text-muted-foreground @[18rem]:inline-flex"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => startMention(editor)}
      >
        <AtSign />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Insert image"
        title="Insert image"
        className="hidden text-muted-foreground @[20rem]:inline-flex"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onAddImage}
      >
        <ImagePlus />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Insert table"
        title="Insert table"
        className="hidden text-muted-foreground @[22rem]:inline-flex"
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
    <BubbleMenu
      editor={editor}
      // For text only: an image has its own tools.
      shouldShow={({ state: { selection } }) => !selection.empty && !(selection instanceof NodeSelection)}
      className="z-20 flex gap-0.5 rounded-[10px] bg-muted/90 p-1 shadow-[0_2px_8px_rgb(0_0_0/0.06)] ring-1 ring-foreground/5"
    >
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

const imageTypes = 'image/png,image/jpeg,image/gif,image/webp,image/bmp,image/avif'

// A hidden picker for images, and what opens it.
function useImagePicker(multiple: boolean, onPick: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null)
  const picker = (
    <input
      ref={input}
      type="file"
      accept={imageTypes}
      multiple={multiple}
      hidden
      onChange={({ target }) => {
        onPick([...(target.files ?? [])])
        // So the same file can be picked again.
        target.value = ''
      }}
    />
  )
  return [picker, () => input.current?.click()] as const
}

// How wide an image is. Fails for a file that isn't one the browser can show.
async function widthOf(file: File) {
  const bitmap = await createImageBitmap(file)
  bitmap.close()
  return bitmap.width
}

export interface RichTextEditorProps {
  html: string | undefined
  label: string
  placeholder: string
  submitLabel: string
  savingLabel: string
  // Empty text can't be saved, as for a comment.
  required?: boolean
  // The space around the text, which matches the closed field's.
  frameClassName: string
  // Who can be mentioned.
  people: MentionPerson[]
  loadAttachment: (url: string) => Promise<Blob>
  uploadAttachment: AzureDevOpsClient['uploadAttachment']
  // Files that aren't images, dropped here together with one.
  onFiles: (files: File[]) => void
  // Images dropped on the closed field, which opened the editor.
  dropped?: ImageDrop
  // Where the text was clicked, for the caret. Without it the caret goes to the end.
  caret?: { x: number; y: number }
  // The closed field's height. The editor opens at it, also while its images load, and only
  // grows, with the text or with the grabber.
  minHeight?: number
  saving: boolean
  // Shown under the text, such as a conflict with an edit in Azure DevOps.
  notice?: ReactNode
  // Undefined when it's empty, which clears a description. Not called when nothing changed: that cancels.
  onSave: (html: string | undefined) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

export default function RichTextEditor({
  html,
  label,
  placeholder,
  submitLabel,
  savingLabel,
  required = false,
  frameClassName,
  people,
  loadAttachment,
  uploadAttachment,
  onFiles,
  dropped,
  caret,
  minHeight = 0,
  saving,
  notice,
  onSave,
  onCancel,
  onDirtyChange,
}: RichTextEditorProps) {
  const [formatBarVisible, toggleFormatBar] = useFormatBarVisible()
  const [height, setHeight] = useState(minHeight)

  const [suggestion, setSuggestion] = useState<MentionSuggestion>()
  const listId = useId()
  const [mentions] = useState(() => createMentionSuggestion(setSuggestion))
  useLayoutEffect(() => mentions.setPeople(people), [mentions, people])

  const queryClient = useQueryClient()
  // An uploaded image is cached by its address, so it shows at once after the save.
  const [uploads] = useState(() => createImageUploads(uploadAttachment, (url, file) => queryClient.setQueryData(attachmentFileKey(url), file)))
  useEffect(() => () => uploads.abortAll(), [uploads])
  const readImage = useCallback(
    async (src: string) => uploads.get(src)?.file ?? loadTextImage(src, loadAttachment),
    [uploads, loadAttachment],
  )
  const loadImage = useCachedImages(readImage)

  // Stands in for a file held over the text, and not for an image dragged within it.
  const heldOver = useRef<EditorView['dragging']>(null)

  const editor = useEditor({
    extensions: [...editorExtensions({ loadImage, uploads, placeholder }), mentions.extension],
    content: editorInput(html ?? ''),
    // The CSP blocks Tiptap's <style> tag; src/index.css has what it needs.
    injectCSS: false,
    editorProps: {
      attributes: { class: 'rich-text flex-1', 'aria-label': label },
      transformPastedHTML: (pasted) => pastedInput(pasted, uploads),
      // A screenshot or a copied image. With text next to it, as from Word or Excel, the text goes in.
      handlePaste: (_view, { clipboardData }) => {
        const files = [...(clipboardData?.files ?? [])].filter(({ type }) => isImageType(type))
        if (files.length === 0 || clipboardData?.getData('text/plain').trim()) return false
        void addImages(files)
        return true
      },
      // `useImageDrop` takes dropped files.
      handleDrop: (_view, event) => Boolean(event.dataTransfer?.files.length),
      handleDoubleClickOn: (_view, _pos, node, _nodePos, _event, direct) => {
        if (direct && node.type.name === 'image') setViewing(node.attrs.src as string)
        return false
      },
      // ProseMirror only draws its line between two blocks when it knows what is dragged.
      handleDOMEvents: {
        dragover: (view, { dataTransfer }) => {
          if (!view.dragging && dataTransfer && holdsImage(dataTransfer.items)) view.dragging = heldOver.current = { slice: imageSlice(view.state), move: false }
          return false
        },
        dragleave: (view, { relatedTarget }) => {
          if (heldOver.current && view.dragging === heldOver.current && !view.dom.contains(relatedTarget as Node | null)) view.dragging = heldOver.current = null
          return false
        },
      },
    },
  })

  const [viewing, setViewing] = useState<string>()
  const [menuAt, setMenuAt] = useState<{ x: number; y: number }>()
  const [describing, setDescribing] = useState(false)
  const image = useEditorState({ editor, selector: ({ editor }) => selectedImage(editor.state) })

  // Starts the uploads. A file that can't be added says why in a toast.
  async function toImages(files: File[]) {
    const images = files.map(async (file): Promise<NewImage | undefined> => {
      const refusal = isImageType(file.type) ? refusalOf(file.size, 0) : "This isn't a kind of image that can be shown"
      const width = refusal ? undefined : await widthOf(file).catch(() => undefined)
      if (width === undefined) {
        toasts.add({ title: `Could not add "${file.name}"`, description: refusal ?? "This image can't be shown" })
        return undefined
      }
      // The editor has closed in the meantime.
      if (editor.isDestroyed) return undefined
      return { src: uploads.add(file), alt: file.name, width: width > mediumWidth ? mediumWidth : undefined }
    })
    return (await Promise.all(images)).filter((image) => image !== undefined)
  }
  async function addImages(files: File[], point?: ImageDrop['point']) {
    const position = point && editor.view.posAtCoords({ left: point.x, top: point.y })?.pos
    const images = await toImages(files)
    if (images.length === 0) return
    editor.view.dispatch(insertImages(editor.state, images, position === undefined ? undefined : dropPlace(editor.state, position)))
    editor.view.focus()
  }
  async function replaceImage({ pos, src }: TextImage, files: File[]) {
    const [next] = await toImages(files.slice(0, 1))
    // Still the same image: the text can change while the file is read.
    if (next && editor.state.doc.nodeAt(pos)?.attrs.src === src) editor.view.dispatch(changeImage(editor.state, pos, { src: next.src, alt: next.alt }))
  }

  const frame = useRef<HTMLDivElement>(null)
  const dropping = useImageDrop(frame, { onImages: ({ images, point }) => void addImages(images, point), onFiles })
  const [addPicker, pickImages] = useImagePicker(true, (files) => void addImages(files))
  const [replacePicker, pickReplacement] = useImagePicker(false, (files) => image && void replaceImage(image, files))

  const actions: ImageActions = {
    resize: (width) => {
      if (image && image.width !== width) editor.view.dispatch(changeImage(editor.state, image.pos, { width: width ?? null }))
    },
    show: () => setViewing(image?.src),
    describe: (alt) => {
      if (image) editor.view.dispatch(changeImage(editor.state, image.pos, { alt }))
      editor.view.focus()
    },
    replace: pickReplacement,
    remove: () => {
      if (image) editor.view.dispatch(removeImage(editor.state, image.pos))
      editor.view.focus()
    },
  }

  function openImageMenu(event: MouseEvent) {
    const element = (event.target as Element).closest('.image-node')
    // From the keyboard, the event can come from the text itself.
    if (!element && (event.button === 2 || !image)) return
    event.preventDefault()
    if (element) editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, editor.view.posAtDOM(element, 0))))
    editor.view.focus()
    setMenuAt({ x: event.clientX, y: event.clientY })
  }

  // Layout effects: they run after `EditorContent` has put the text in the page, and
  // before the first paint. Tiptap's `onMount` fires earlier, in a detached element.

  // The caret goes where the text was clicked, so a word can be fixed in place. The
  // editor's text sits where the closed field's was, so the same point finds it.
  // Read once: the click belongs to the opening.
  const [openingCaret] = useState(caret)
  useLayoutEffect(() => {
    const position = openingCaret && editor.view.posAtCoords({ left: openingCaret.x, top: openingCaret.y })
    editor.commands.focus(position ? position.pos : 'end')
  }, [editor, openingCaret])

  // Once, also when React runs the effect twice in development.
  const openedWith = useRef(dropped)
  const addDropped = useEffectEvent(({ images, point }: ImageDrop) => void addImages(images, point))
  useEffect(() => {
    if (openedWith.current) addDropped(openedWith.current)
    openedWith.current = undefined
  }, [])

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

  // Tells a screen reader which person is highlighted, as the focus stays in the text.
  const activeOption = suggestion?.people.length ? mentionOptionId(listId, suggestion.active) : undefined
  useEffect(() => {
    if (!activeOption) return
    const text = editor.view.dom
    text.setAttribute('aria-controls', listId)
    text.setAttribute('aria-activedescendant', activeOption)
    return () => {
      text.removeAttribute('aria-controls')
      text.removeAttribute('aria-activedescendant')
    }
  }, [editor, listId, activeOption])

  const filled = useEditorState({ editor, selector: ({ editor }) => hasContent(editor) })
  // The save waits for the images in the text, and not for one that was removed again.
  useSyncExternalStore(uploads.subscribe, uploads.version)
  const pending = useEditorState({ editor, selector: ({ editor }) => imagesIn(editor.state.doc).map(({ src }) => uploads.get(src)?.status).filter((status) => status === 'uploading' || status === 'failed') })
  const failed = pending.includes('failed')
  const disabled = saving || (required && !filled) || pending.length > 0

  // An image's tools show even when formatting is hidden.
  const barVisible = formatBarVisible || image !== undefined

  function save() {
    if (disabled) return
    if (editor.state.doc.eq(initial)) onCancel()
    else onSave(editorHtml(editor, uploads))
  }

  return (
    <>
      {/* Escape leaves the editor without closing the dialog, and Ctrl/Cmd+Enter saves. */}
      <div
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            // The first Escape only closes the list of people, or lets go of the image.
            if (mentions.tookEscape(event.nativeEvent)) return
            if (image) editor.view.dispatch(caretAfter(editor.state.tr, editor.state.selection.to))
            else onCancel()
          } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            save()
          }
        }}
      >
        <div
          ref={frame}
          style={{ minHeight: height }}
          onMouseMove={() => setTyping(false)}
          className={cn('relative flex flex-col rounded-md ring-1 ring-border focus-within:ring-2 focus-within:ring-ring', dropping && 'ring-2 ring-ring', frameClassName)}
        >
          {/* Positioned, for the selection menu that Tiptap places inside it. */}
          <EditorContent editor={editor} className="relative flex flex-1 flex-col" onContextMenu={openImageMenu} />
          <SelectionMenu editor={editor} />
          {suggestion && <MentionList id={listId} suggestion={suggestion} />}

          <Button
            variant="ghost"
            size="xs"
            aria-label={formatBarVisible ? 'Hide formatting' : 'Show formatting'}
            aria-pressed={formatBarVisible}
            title="Formatting"
            onClick={toggleFormatBar}
            className={cn('absolute top-0.5 right-0.5 z-10 gap-px bg-popover font-normal text-muted-foreground', typing && 'invisible')}
          >
            <span className="font-bold">B</span>
            <span className="font-serif italic">I</span>
            <span className="underline underline-offset-2">U</span>
          </Button>

          {/* In room that the closed field keeps too, and in view while a long description scrolls.
              Hiding slides it down out of sight, as in the notes app. `overflow-clip` hides it
              without breaking `sticky`. */}
          <div className={cn('pointer-events-none @container sticky bottom-0 z-10 -mx-2 shrink-0 overflow-clip px-2', formatBarRoom)}>
            <div
              inert={!barVisible}
              className={cn(
                'flex h-full items-center justify-center transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
                barVisible ? '*:pointer-events-auto' : 'translate-y-[calc(100%+0.5rem)] opacity-0',
              )}
            >
              <FormatBar
                editor={editor}
                imageTools={image && <ImageTools image={image} actions={actions} describing={describing} onDescribing={setDescribing} />}
                onAddImage={pickImages}
              />
            </div>
          </div>
          <HeightGrabber label={label} min={minHeight} onResize={setHeight} />
        </div>

        {notice}

        <div className={cn('flex items-center justify-end gap-2', editorButtonsRoom)}>
          <span role="status" className={cn('mr-auto min-w-0 truncate', failed ? 'text-destructive' : 'text-muted-foreground')}>
            {failed ? "An image didn't upload" : pending.length > 0 && 'Uploading…'}
          </span>
          <Button variant="outline" size="sm" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={disabled} onClick={save}>
            {saving ? savingLabel : submitLabel}
          </Button>
        </div>

        {addPicker}
        {replacePicker}
        <ImageMenu at={menuAt} image={image} actions={actions} onDescribe={() => setDescribing(true)} onClose={() => setMenuAt(undefined)} editorElement={() => editor.view.dom} />
      </div>

      {/* Outside the element above, as its Escape would reach that too. */}
      <ImageViewer
        images={viewing === undefined ? [] : toViewerImages(imagesIn(editor.state.doc).map(({ src, alt }) => ({ src, alt, name: uploads.get(src)?.file.name })))}
        url={viewing}
        loadAttachment={readImage}
        onView={setViewing}
      />
    </>
  )
}
