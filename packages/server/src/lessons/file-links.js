/**
 * Signed links to uploaded lesson files. <video> and <iframe> cannot send a login header, so the permission is in the
 * address: whoever may see a lesson gets its files with a key that ends after some hours.
 */

import { createHmac, timingSafeEqual } from 'crypto'
import { JWT_SECRET } from '../auth/auth-secret.js'
import { existingFiles } from '../files/stored-files.js'

const HOUR = 3600
const VALID_HOURS = 5

const HOST = String.raw`(?<![A-Za-z0-9])[hH][tT][tT][pP][sS]?:\/\/[^\s"'<>()\\/]+`
const FILE = String.raw`\/uploads\/(videos|courses)\/([\w-]+(?:\.[\w-]+)*)`
/** An existing query goes, a #page=3 stays. Full stops and marks at the end belong to the text. */
const TAIL = String.raw`(?:\?[^\s"'<>()#*\\]*\w)?(#[\w=&,.:-]*\w)?`
/** With a host, or a path that does not go on from another folder. */
const START = String.raw`(?:${HOST}|(?<![\w.:/-]))`
const ADDRESS = new RegExp(`${START}${FILE}${TAIL}`, 'g')
const ANY_FILE = new RegExp(FILE, 'g')
const WITH_KEY = new RegExp(String.raw`(${START}${FILE})\?key=\d+\.[\w-]{43}(?![\w-])`, 'g')

/** The parts of a markdown text that matter for addresses; the first that fits counts. */
const MARKDOWN = new RegExp([
  '`[^`\\n]+`', // code
  String.raw`\[[^\[\]]*(?=\][(\[:])`, // the text of a link
  String.raw`(?<target>\](?:\(|:)\s*<?${START}${FILE}${TAIL})`,
  String.raw`<(?<auto>${HOST}${FILE}${TAIL})>`,
  String.raw`(?<tag><[A-Za-z][^<>]*>)`,
  `(?<bare>${HOST}${FILE}${TAIL})`
].map((part) => part.replaceAll('(videos|courses)', '(?:videos|courses)')).join('|'), 'g')

const seconds = () => Math.floor(Date.now() / 1000)

/** The line breaks keep these signatures apart from those of login tokens. */
const signature = (folder, name, ends) => createHmac('sha256', JWT_SECRET).update(`file\n${folder}\n${name}\n${ends}`).digest('base64url')

function signedPath(folder, name, fragment = '') {
  // Full hours: the address stays the same for a while, so the browser can use the file it already has.
  const ends = (Math.ceil(seconds() / HOUR) + VALID_HOURS) * HOUR
  return `/uploads/${folder}/${name}?key=${ends}.${signature(folder, name, ends)}${fragment}`
}

const withoutUnderscores = (name) => name.replace(/_+$/, '') // _address_ in markdown

/** Every stored file a text may mean. */
const keysIn = (text) => [...text.matchAll(ANY_FILE)].flatMap(([, folder, name]) => [`${folder}/${name}`, `${folder}/${withoutUnderscores(name)}`])

/**
 * @param {Set<string>} files - the files this server has; only these get a link
 * @returns {{ sign: Function, signMarkdown: Function }}
 */
export function fileLinkSigner(files) {
  const exists = (folder, name) => files.has(`${folder}/${name}`)

  const replaceAddresses = (text, write) => text.replace(ADDRESS, (address, folder, name, fragment) => {
    if (exists(folder, name)) return write(signedPath(folder, name, fragment), name)
    const bareName = withoutUnderscores(name)
    return bareName !== name && !fragment && exists(folder, bareName) ? write(signedPath(folder, bareName), bareName) + name.slice(bareName.length) : address
  })

  /**
   * @param {string|null} text - an address, or a text with addresses in it such as JSON
   * @returns {string|null} the same with signed links to the files this server has
   */
  const sign = (text) => (typeof text === 'string' ? replaceAddresses(text, (link) => link) : text)

  /** Like sign for notes. Markdown makes a link of a bare address only with its host, so the link is written out. */
  function signMarkdown(text) {
    if (typeof text !== 'string') return text
    const asLink = (address) => replaceAddresses(address, (link, name) => `[${name}](${link})`)
    return text.replace(MARKDOWN, (part, ...rest) => {
      const { target, tag, auto, bare } = rest.at(-1)
      if (target) return sign(part)
      // The = of the key is only allowed in an attribute with quotes.
      if (tag) return sign(part).replace(/(\s[\w-]+=)(\/uploads\/[^\s"'>]*\?key=[^\s"'>]*)/g, '$1"$2"')
      if (bare) return asLink(bare)
      const link = auto && asLink(auto)
      return link && link !== auto ? link : part
    })
  }

  return { sign, signMarkdown }
}

/** @param {Array<string|null>} texts - everything that is going to be signed, so that one query is enough */
export const fileLinkSignerFor = async (texts) =>
  fileLinkSigner(await existingFiles(texts.filter((text) => typeof text === 'string').flatMap(keysIn)))

/** @returns {number} seconds the key is still good for; 0 when it is wrong or has ended */
export function keyValidFor(folder, name, key = '') {
  const [ends, given = ''] = key.split('.')
  const expected = Buffer.from(signature(folder, name, ends))
  const actual = Buffer.from(given)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return 0
  return Math.max(0, Number(ends) - seconds())
}

/** Keys are for reading only: a copied one is not stored. */
export const withoutKeys = (data) => JSON.parse(JSON.stringify(data), (_field, value) => (typeof value === 'string' ? value.replace(WITH_KEY, '$1') : value))

/** For the log. */
export const hideKeys = (line) => line.replace(/([?&](?:token|key)=)[^&\s]+/g, '$1***')
