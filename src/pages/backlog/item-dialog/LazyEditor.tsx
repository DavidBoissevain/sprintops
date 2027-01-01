import { Component, createElement, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Failure } from './DialogParts.tsx'
import type { RichTextEditorProps } from './RichTextEditor.tsx'

// Kept once it's loaded, so the next editor opens at once.
let loaded: ComponentType<RichTextEditorProps> | undefined

// Tiptap loads on the first edit, so reading an item doesn't pay for it. Without `lazy` and
// `Suspense`: React can hold a suspended editor back for a moment after rendering it, and
// Tiptap destroys an editor that isn't in the page right away. The first opening then failed.
function useRichTextEditor() {
  const [editor, setEditor] = useState(() => loaded)
  const [error, setError] = useState<Error>()

  useEffect(() => {
    if (loaded) return
    let cancelled = false
    import('./RichTextEditor.tsx').then(
      (module) => {
        loaded = module.default
        if (!cancelled) setEditor(() => module.default)
      },
      (reason: Error) => {
        if (!cancelled) setError(reason)
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  // For the boundary to show.
  if (error) throw error
  return editor
}

// A failure in the editor, or in loading it, shows in place of a white page.
class EditorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-start gap-2">
        <Failure>Could not open the editor: {this.state.error.message}</Failure>
        <Button variant="outline" size="sm" onClick={this.props.onClose}>
          Close
        </Button>
      </div>
    )
  }
}

type LazyEditorProps = RichTextEditorProps & { fallback: ReactNode }

function LoadedEditor({ fallback, ...props }: LazyEditorProps) {
  const editor = useRichTextEditor()
  return editor ? createElement(editor, props) : fallback
}

// The editor for the description and for a comment. `fallback` is the closed field, which stays until the editor is there.
export function LazyEditor(props: LazyEditorProps) {
  return (
    <EditorBoundary onClose={props.onCancel}>
      <LoadedEditor {...props} />
    </EditorBoundary>
  )
}
