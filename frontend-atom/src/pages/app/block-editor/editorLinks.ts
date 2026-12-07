import { Extension, Node } from '@tiptap/core'
import { DOMSerializer } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'

import { LinkCardView } from './LinkCardView'
import { webLink } from './linkAddress'

export const EditorInlineLink = Extension.create({
  name: 'editorInlineLink',

  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        markViews: {
          link(mark, view, inline) {
            const document = view.dom.ownerDocument
            // Keep the Link mark's URL validation and clipboard serialization.
            const { dom } = DOMSerializer.renderSpec(document, mark.type.spec.toDOM!(mark, inline))
            const anchor = dom as HTMLAnchorElement
            const contentDOM = document.createElement('span')
            anchor.append(contentDOM)
            if (!anchor.getAttribute('href')) {
              anchor.removeAttribute('href')
              return { dom: anchor, contentDOM }
            }

            anchor.classList.add('cubs-editor-inline-link')
            const icon = document.createElement('span')
            icon.className = 'cubs-editor-link-icon'
            icon.contentEditable = 'false'
            icon.setAttribute('aria-hidden', 'true')
            anchor.append(icon)
            icon.addEventListener('mousedown', (event) => {
              if (view.editable) event.preventDefault()
            })
            anchor.addEventListener('click', (event) => {
              if (!view.editable) return
              event.preventDefault()
              if (event.target === icon || event.metaKey || event.ctrlKey || event.detail === 0) {
                document.defaultView?.open(anchor.href, '_blank', 'noopener,noreferrer')
              }
            })
            return { dom: anchor, contentDOM }
          },
        },
      },
    })]
  },
})

export const LinkCard = Node.create({
  name: 'linkCard',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      href: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-href'),
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-link-title') ?? '',
      },
    }
  },

  parseHTML() {
    return [{
      tag: 'figure[data-editor-link-card][data-href]',
      getAttrs: (element) => webLink(element.getAttribute('data-href')) ? null : false,
    }]
  },

  renderHTML({ node }) {
    const url = webLink(node.attrs.href)
    if (!url) return ['span', typeof node.attrs.title === 'string' ? node.attrs.title : '']
    const title = typeof node.attrs.title === 'string' ? node.attrs.title : ''
    return ['figure', {
      'data-editor-link-card': '',
      'data-href': url.href,
      'data-link-title': title,
    }, ['a', {
      href: url.href,
      target: '_blank',
      rel: 'noopener noreferrer',
    }, title || url.hostname]]
  },

  addNodeView() {
    return ReactNodeViewRenderer(LinkCardView)
  },
})
