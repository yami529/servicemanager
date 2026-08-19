import { describe, it, expect } from 'vitest'
import { mobileSchema } from '@/lib/graphql/schema/mobile'

describe('mobileSchema workflow mutations', () => {
  it('exposes the full workflow execution lifecycle', () => {
    const mutationType = mobileSchema.getMutationType()
    expect(mutationType).toBeDefined()

    const fields = mutationType!.getFields()

    // Regression guard: cancelWorkflowExecution existed on the base schema
    // and worked on the admin endpoint, but was missing from
    // MOBILE_MUTATION_FIELDS in lib/graphql/schema/mobile/index.ts, so the
    // mobile app got "Cannot query field cancelWorkflowExecution on type
    // Mutation" - the field genuinely didn't exist on the filtered mobile
    // schema. Assert the whole lifecycle stays in sync going forward.
    for (const name of [
      'startWorkflowExecution',
      'executeWorkflowStep',
      'completeWorkflowExecution',
      'cancelWorkflowExecution',
    ]) {
      expect(fields[name], `${name} missing from mobile schema Mutation type`).toBeDefined()
    }
  })
})
