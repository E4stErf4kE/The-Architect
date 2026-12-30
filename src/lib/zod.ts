import { z } from 'zod'

// Configure before creating any object schemas. Even Zod's Function probe trips script-src.
z.config({ jitless: true })

export { z }
