import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const unarchiveCard: MutationResolvers['unarchiveCard'] = async (_, { id }, { user: { userId } }) =>
  adaptCardDTO(await new CardService(userId).unarchive(id));
