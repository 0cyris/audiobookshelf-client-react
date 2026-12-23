import { adjacentPage, computeLayout, nextZoomLevel, PAGE_GAP, pageAtScroll, visiblePages, type LayoutOptions } from '@/fork/pdf/layout'
import { EXPECTED_PDFJS_VERSION } from '@/fork/pdf/pdfjs'

const portrait = { width: 600, height: 800 }
const map = { width: 1200, height: 800 }

function layoutFor(patch: Partial<LayoutOptions> = {}) {
  return computeLayout({
    sizes: Array(10).fill(portrait),
    rotation: 0,
    renderMode: 'scroll',
    zoom: { mode: 'custom', scale: 1 },
    container: { width: 1000, height: 700 },
    ...patch
  })
}

describe('fork PDF layout', () => {
  it('fits the width of the widest page', () => {
    const layout = layoutFor({ sizes: [portrait, map], zoom: { mode: 'width' } })
    expect(layout.scale).to.be.closeTo((1000 - 2 * PAGE_GAP) / 1200, 0.0001)
  })

  it('fits the full page', () => {
    const layout = layoutFor({ zoom: { mode: 'page' } })
    expect(layout.scale).to.be.closeTo((700 - 2 * PAGE_GAP) / 800, 0.0001)
  })

  it('swaps width and height for a quarter turn', () => {
    const [box] = layoutFor({ rotation: 90 }).rows[0].pages
    expect([box.width, box.height]).to.deep.equal([800, 600])
  })

  it('stacks mixed page sizes and centers each row', () => {
    const { rows } = layoutFor({ sizes: [portrait, map, portrait] })
    expect(rows[1].top).to.equal(rows[0].top + 800 + PAGE_GAP)
    const centers = rows.map(({ pages: [box] }) => box.left + box.width / 2)
    expect(new Set(centers).size).to.equal(1)
  })

  it('pairs pages like a book', () => {
    const groups = (count: number) =>
      layoutFor({ renderMode: 'spread', sizes: Array(count).fill(portrait) }).rows.map((row) => row.pages.map((box) => box.page))
    expect(groups(5)).to.deep.equal([[1], [2, 3], [4, 5]])
    expect(groups(4)).to.deep.equal([[1], [2, 3], [4]])
  })

  it('moves by pair in two page mode and stops at the ends', () => {
    const layout = layoutFor({ renderMode: 'spread' })
    expect(adjacentPage(layout, 1, 1)).to.equal(2)
    expect(adjacentPage(layout, 3, 1)).to.equal(4)
    expect(adjacentPage(layout, 4, -1)).to.equal(2)
    expect(adjacentPage(layout, 1, -1)).to.equal(null)
    expect(adjacentPage(layout, 10, 1)).to.equal(null)
  })

  it('finds the current page and draws only nearby pages', () => {
    const layout = layoutFor()
    const top = layout.rows[4].top
    expect(pageAtScroll(layout, top, 700)).to.equal(5)
    expect(visiblePages(layout, top, 700).map((box) => box.page)).to.deep.equal([4, 5, 6])
    expect(visiblePages(layout, layout.height, 700).map((box) => box.page)).to.deep.equal([9, 10])
  })

  it('steps through the zoom levels from any scale', () => {
    expect(nextZoomLevel(1.1, 1)).to.equal(1.25)
    expect(nextZoomLevel(1.1, -1)).to.equal(1)
    expect(nextZoomLevel(6, 1)).to.equal(null)
    expect(nextZoomLevel(0.25, -1)).to.equal(null)
  })
})

describe('fork PDF.js files', () => {
  it('match the version that the fork is tested with', () => {
    cy.readFile('public/vendor/pdfjs/pdf.mjs').should('include', `pdfjsVersion = ${EXPECTED_PDFJS_VERSION}`)
  })
})
