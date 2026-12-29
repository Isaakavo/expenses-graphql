import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const cardById: QueryResolvers['cardById'] = async (_, { cardId }, { user: { userId } }) =>
  adaptCardDTO(await new CardService(userId).get(cardId));
