import { destinationCoordinates, rotatedY } from '@/fork/pdf/destinations'
import { highlightMatches } from '@/fork/pdf/highlights'
import { activeOutlineId, flattenOutline, visibleOutlineItems } from '@/fork/pdf/outline'
import type { PdfOutlineNode } from '@/fork/pdf/pdfjs'
import { buildPageText, findMatches, itemIndexAt, normalizeQuery, type SearchMatch } from '@/fork/pdf/search'

const line = (str: string, hasEOL = false) => ({ str, hasEOL })
const search = (items: ReturnType<typeof line>[], query: string) => {
  const text = buildPageText(items)
  return findMatches(text, normalizeQuery(query)).map(({ start, end }) => text.raw.slice(start, end))
}

describe('fork PDF search', () => {
  it('ignores case, ligatures, soft hyphens and line breaks', () => {
    expect(search([line('The \ufb01re Drag\u00adon')], 'FIRE dragon')).to.deep.equal(['\ufb01re Drag\u00adon'])
    expect(search([line('ancient', true), line('treasure')], 'ancient  treasure')).to.deep.equal(['ancient\ntreasure'])
  })

  it('treats the query as plain text', () => {
    expect(search([line('roll 1d6 (fire) + 2')], '(fire) +')).to.deep.equal(['(fire) +'])
    expect(search([line('abc')], 'a.c')).to.deep.equal([])
    expect(search([line('abc')], '  ')).to.deep.equal([])
  })

  it('finds each match one time and makes an excerpt', () => {
    const text = buildPageText([line('x'.repeat(100)), line(' goblin goblin ', true), line('end')])
    const matches = findMatches(text, 'goblin')
    expect(matches).to.have.length(2)
    expect(matches[0].excerpt).to.equal(`${'x'.repeat(44)} goblin goblin end`)
  })

  it('finds the text item for a position', () => {
    expect([0, 4, 5, 9, 20].map((position) => itemIndexAt([0, 5, 10], position))).to.deep.equal([0, 0, 1, 1, 2])
  })

  it('highlights a match that covers several elements without changing them', () => {
    const items = [line('an old dra'), line('gon', true), line('sleeps')]
    const divs = items.map(({ str }) => {
      const span = document.createElement('span')
      span.textContent = str
      document.body.append(span)
      return span
    })
    const text = buildPageText(items)
    const [match] = findMatches(text, 'dragon sleeps')
    const clear = highlightMatches(divs, [{ ...match, id: 0, page: 1, itemStarts: text.itemStarts } as SearchMatch], 0)
    const highlight = CSS.highlights.get('fork-pdf-match-active')!
    expect(Array.from(highlight, String)).to.deep.equal(['dragonsleeps'])
    expect(divs[0].childElementCount).to.equal(0)
    clear()
    expect(highlight.size).to.equal(0)
    divs.forEach((div) => div.remove())
  })
})

describe('fork PDF destinations', () => {
  it('reads the position from each destination type', () => {
    const dest = (name: string, ...args: unknown[]) => destinationCoordinates([0, { name }, ...args])
    expect(dest('XYZ', 10, 700, null)).to.deep.equal({ x: 10, y: 700 })
    expect(dest('XYZ', null, 700)).to.deep.equal({ x: 0, y: 700 })
    expect(dest('FitH', 650)).to.deep.equal({ x: 0, y: 650 })
    expect(dest('FitR', 1, 2, 3, 4)).to.deep.equal({ x: 1, y: 4 })
    expect(dest('Fit')).to.equal(null)
    expect(dest('XYZ', null, null, null)).to.equal(null)
  })

  it('rotates a point clockwise', () => {
    const point = { x: 0.1, y: 0.3 }
    expect([0, 90, 180, 270].map((rotation) => rotatedY(point, rotation))).to.deep.equal([0.3, 0.1, 0.7, 0.9])
    expect(rotatedY(undefined, 180)).to.equal(0)
  })
})

describe('fork PDF outline', () => {
  const node = (title: string, items: PdfOutlineNode[] = []): PdfOutlineNode => ({ title, dest: title, items })
  const items = flattenOutline([node('One', [node('One A'), node('One B', [node('Deep')])]), node(' Two\n words ')])
  const targets = new Map([1, 1, 1, 2, 5].map((page, id) => [id, { page, point: { x: 0, y: id * 0.2 } }]))
  const all = new Set(items.map((item) => item.id))
  const active = (page: number, y: number, expanded = all) => items[activeOutlineId(items, targets, expanded, { page, y, rotation: 0 })!]?.title

  it('keeps the tree in a flat list', () => {
    expect(items.map((item) => [item.title, item.depth, item.parentId])).to.deep.equal([
      ['One', 0, null],
      ['One A', 1, 0],
      ['One B', 1, 0],
      ['Deep', 2, 2],
      ['Two words', 0, null]
    ])
  })

  it('hides the children of a collapsed item at every level', () => {
    const titles = (expanded: number[]) => visibleOutlineItems(items, new Set(expanded)).map((item) => item.title)
    expect(titles([])).to.deep.equal(['One', 'Two words'])
    expect(titles([2])).to.deep.equal(['One', 'Two words'])
    expect(titles([0])).to.deep.equal(['One', 'One A', 'One B', 'Two words'])
  })

  it('finds the section in view, or its collapsed parent', () => {
    expect(active(1, 0.25)).to.equal('One A')
    expect(active(3, 0)).to.equal('Deep')
    expect(active(3, 0, new Set([0]))).to.equal('One B')
    expect(active(3, 0, new Set([2]))).to.equal('One')
    expect(active(5, 0.9)).to.equal('Two words')
  })
})
