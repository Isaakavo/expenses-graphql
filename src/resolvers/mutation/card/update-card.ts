import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const updateCard: MutationResolvers['updateCard'] = async (
  _,
  { input: { id, ...fields } },
  { user: { userId } }
) => adaptCardDTO(await new CardService(userId).update(id, fields));
