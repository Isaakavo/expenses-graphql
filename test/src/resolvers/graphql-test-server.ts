import { readFileSync } from 'fs';
import { ApolloServer } from '@apollo/server';
import DataLoader from 'dataloader';
import { Sequelize } from 'sequelize';
import { AxiosInstance } from 'axios';
import { GraphQLFormattedError } from 'graphql';
import type { Context } from '../../../src/index.js';
import type { Loaders } from '../../../src/loaders/index.js';
import resolvers from '../../../src/resolvers/index.js';
import { initModels } from '../../../src/models/init-models.js';
import { associateModels } from '../../../src/models/associations.js';

export const userId = 'user-1';

export const sequelizeClient = new Sequelize({ dialect: 'postgres', logging: false });

initModels(sequelizeClient);
associateModels();

const typeDefs = readFileSync(new URL('../../../schema.graphql', import.meta.url), {
  encoding: 'utf-8',
});

const server = new ApolloServer<Context>({ typeDefs, resolvers });

const emptyLoader = <V>(value: V) =>
  new DataLoader<string, V>(async (keys) => keys.map(() => value));

export const buildLoaders = (overrides: Partial<Loaders> = {}): Loaders => ({
  goalExpenses: emptyLoader([]),
  goalAmounts: emptyLoader(null),
  goalReimbursements: emptyLoader([]),
  expenseRecurrences: emptyLoader(null),
  savingsSummaries: emptyLoader(null),
  ...overrides,
});

export const buildContext = (overrides: Partial<Context> = {}): Context => ({
  sequelizeClient,
  axiosClient: {} as AxiosInstance,
  user: { userId, exp: 9999999999 },
  loaders: buildLoaders(),
  ...overrides,
});

export type OperationResult<TData> = {
  data?: TData | null;
  errors?: ReadonlyArray<GraphQLFormattedError>;
};

export const execute = async <TData = Record<string, unknown>>(
  query: string,
  variables: Record<string, unknown> = {},
  contextValue: Context = buildContext()
): Promise<OperationResult<TData>> => {
  const response = await server.executeOperation<TData>({ query, variables }, { contextValue });

  if (response.body.kind !== 'single') {
    throw new Error('Expected a single GraphQL result');
  }

  return response.body.singleResult;
};
