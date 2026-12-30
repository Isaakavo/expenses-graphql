import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const setCardCreditSettings: MutationResolvers['setCardCreditSettings'] = async (
  _,
  { cardId, input },
  { user: { userId } }
) => adaptCardDTO(await new CardService(userId).setCreditSettings(cardId, input));
