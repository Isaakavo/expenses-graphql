import { adaptCardDTO } from '../../../adapters/card-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { CardService } from '../../../service/card-service.js';

export const cardList: QueryResolvers['cardList'] = async (
  _,
  { includeArchived },
  { user: { userId } }
) => (await new CardService(userId).list(includeArchived)).map(adaptCardDTO);
