import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const createCard: MutationResolvers['createCard'] = async (
  _,
  { input },
  { user: { userId } }
) => adaptCardDTO(await new CardService(userId).create(input));
