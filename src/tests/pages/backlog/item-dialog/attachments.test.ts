import { describe, expect, it } from 'vitest'
import type { WorkItemRelation } from '../../../../lib/azure-devops.ts'
import { formatSize, hasThumbnail, isLinked, kindOf, linkPatch, refusalOf, splitName, toAttachments, unlinkPatch, withoutLink } from '../../../../pages/backlog/item-dialog/attachments.ts'

const MB = 1024 * 1024
const address = (id: string) => `https://dev.azure.com/contoso/p/_apis/wit/attachments/${id}`
const file = (id: string, authorizedDate: string): WorkItemRelation => ({ rel: 'AttachedFile', url: address(id), attributes: { name: `${id}.txt`, resourceSize: 10, authorizedDate } })
const parent: WorkItemRelation = { rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/contoso/_apis/wit/workItems/5' }
const relations = [parent, file('old', '2026-12-01T10:00:00.413Z'), file('new', '2026-12-02T10:00:00.15Z')]

describe('toAttachments', () => {
  it('takes only the files, newest first', () => {
    expect(toAttachments(relations)).toEqual([
      { url: address('new'), name: 'new.txt', size: 10, addedOn: '2026-12-02T10:00:00.15Z' },
      { url: address('old'), name: 'old.txt', size: 10, addedOn: '2026-12-01T10:00:00.413Z' },
    ])
  })

  it('is empty for an item without links', () => {
    expect(toAttachments(undefined)).toEqual([])
  })
})

describe('links', () => {
  it('links a file under its name', () => {
    expect(linkPatch(address('a'), 'a.txt')).toEqual([{ op: 'add', path: '/relations/-', value: { rel: 'AttachedFile', url: address('a'), attributes: { name: 'a.txt' } } }])
  })

  it("finds a file by its upload's URL, which has a query", () => {
    expect(isLinked(relations, `${address('new')}?fileName=new.txt`)).toBe(true)
    expect(isLinked(relations, address('other'))).toBe(false)
  })

  it("removes by the place among all links, after testing that it's this file", () => {
    expect(unlinkPatch(relations, address('new'))).toEqual([
      { op: 'test', path: '/relations/2/url', value: address('new') },
      { op: 'remove', path: '/relations/2' },
    ])
    expect(withoutLink(relations, address('new'))).toEqual(relations.slice(0, 2))
  })

  it('has nothing to remove when the file is gone', () => {
    expect(unlinkPatch(relations, address('other'))).toBeUndefined()
    expect(withoutLink(relations, address('other'))).toEqual(relations)
  })
})

describe('refusalOf', () => {
  it('takes a file of exactly 60 MB, and the 100th file', () => {
    expect(refusalOf(60 * MB, 99)).toBeUndefined()
  })

  it('refuses a larger file, and one more than 100', () => {
    expect(refusalOf(60 * MB + 1, 0)).toBe('61 MB is over the 60 MB limit')
    expect(refusalOf(1, 100)).toBe('An item can have at most 100 attachments')
  })
})

it.each([
  [0, '0 KB'],
  [10, '1 KB'],
  [342 * 1024, '342 KB'],
  [MB - 1, '1.0 MB'],
  [1.25 * MB, '1.3 MB'],
  [38 * MB, '38 MB'],
])('shows %i bytes as %s', (bytes, text) => {
  expect(formatSize(bytes)).toBe(text)
})

it.each([
  ['Screenshot of the payment step.png', 'Screenshot of the payment s', 'tep.png'],
  ['a.png', '', 'a.png'],
  ['no extension', 'no extens', 'ion'],
])('splits %s before its last letters', (name, start, end) => {
  expect(splitName(name)).toEqual({ start, end })
})

it.each([
  ['photo.JPG', 'image'],
  ['drawing.svg', 'code'],
  ['page.html', 'code'],
  ['terms.pdf', 'text'],
  ['numbers.xlsx', 'sheet'],
  ['LICENSE', 'other'],
])('knows %s as %s', (name, kind) => {
  expect(kindOf(name)).toBe(kind)
})

it('loads only images up to 10 MB for the list', () => {
  const image = { url: '', name: 'a.png', size: 10 * MB, addedOn: undefined }
  expect(hasThumbnail(image)).toBe(true)
  expect(hasThumbnail({ ...image, size: 10 * MB + 1 })).toBe(false)
  expect(hasThumbnail({ ...image, name: 'a.svg' })).toBe(false)
})
