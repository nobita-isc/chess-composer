/** Random instead of counting up: a copied or new account with the same id must not accept old sessions. */

import { randomInt } from 'crypto'

export const newTokenVersion = () => randomInt(1, 2 ** 31)
