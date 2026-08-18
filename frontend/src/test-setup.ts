import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Testing Library only unmounts between tests by itself when Vitest globals are
// enabled. They are not, so that each test file states its imports; without
// this the rendered output of one test is still in the document during the next.
afterEach(cleanup)
