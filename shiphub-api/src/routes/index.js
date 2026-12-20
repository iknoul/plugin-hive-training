import express from 'express';
import { authRouter, authenticate } from '../modules/auth/index.js';
import carrierHookRouter from './carrier-webhook.route.js'
import sellerDashboardRouter from './seller-dashboard.route.js'
import sellerSearchRouter from './seller-search.route.js'
import { authorize } from '../core/middleware/authorization.js';

const app = express();

app.use(express.json());

app.use('/auth', authRouter);

app.use('/webhooks', carrierHookRouter);

app.use('/dashboard', 
    authenticate, 
    authorize('SELLER'), 
    sellerDashboardRouter
);

// for project submission, search endpoint required, point to same set of handlers as /dashboard
app.use('/search', 
    authenticate, 
    authorize('SELLER'), 
    sellerSearchRouter
);



export default app;