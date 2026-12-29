import { MutationResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const deleteCard: MutationResolvers['deleteCard'] = async (
  _,
  { id },
  { user: { userId } }
) => new CardService(userId).delete(id);
