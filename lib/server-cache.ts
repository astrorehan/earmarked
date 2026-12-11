import { unstable_cache } from 'next/cache'
import { keepArchive } from './onyx-archive'

// Tests and the command-line tools use the same modules without a Next server, and only the server has this cache.
if (process.env.NEXT_RUNTIME === 'nodejs') {
  keepArchive((key, load) => unstable_cache(load, [key], { revalidate: false })())
}
