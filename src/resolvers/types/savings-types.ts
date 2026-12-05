import { SavingsFundResolvers } from '../../generated/graphql.js';
import { adaptSavingsSummary } from '../../adapters/savings-adapter.js';

export const SavingsFund: SavingsFundResolvers = {
  summary: async (parent, _, { loaders }) => {
    const summary = await loaders.savingsSummaries.load(parent.id);

    return summary && adaptSavingsSummary(summary);
  },
};
