import { checkLimit } from '../../graphql/validators/graphql-limit-validatoin.js';
import { getAllItems } from './item.service.js';
import { requireAuth } from '../../core/security/guards.js';
import { validateReqBody } from '../../core/http/req-body.validator.js';

export const ItemResolvers = {
    Query: {     
        catalogItems: async (_, {search, limit = 30}, ctx) => {
            requireAuth(ctx);
            validateReqBody({ search }, {
                schema: {
                    search: "string",
                },
            });
            checkLimit(limit);
            
            return await getAllItems({filters:{search}, limit})
        }
    }
}