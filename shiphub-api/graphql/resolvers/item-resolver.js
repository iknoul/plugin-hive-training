import { checkLimit } from '../validators/graphql-limit-validatoin.js';
import { getAllItems } from '../../services/item.service.js';
import { requireAuth } from '../../authorization/guards.js';

export const ItemResolvers = {
    Query: {     
        catalogItems: async (_, {search, limit = 30}, ctx) => {
            requireAuth(ctx);
            validateReqBody({ search });
            checkLimit(limit);
            
            return await getAllItems({filters:{search}, limit})
        }
    }
}