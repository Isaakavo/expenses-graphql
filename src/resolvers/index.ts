import { Resolvers } from 'generated/graphql';
import Query from './queries.js';
import Mutation from './mutation.js'
import { Goal } from './types/goal-types.js';
import { Expense } from './types/expense-types.js';
import { SavingsFund } from './types/savings-types.js';
import { Date as DateScalar } from '../scalars/date.js';

const resolvers: Resolvers = { Date: DateScalar, Query, Mutation, Goal, Expense, SavingsFund };

export default resolvers;
