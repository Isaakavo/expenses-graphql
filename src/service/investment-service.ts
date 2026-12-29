import {GraphQLError} from 'graphql';
import {InvestmentRecordInput, InvestmentRepository} from '../repository/investment-repository.js';
import {Sequelize} from 'sequelize';
import {fetchTodayUdiValue, UdiDatosResponse} from '../clients/banxico/udi-client.js';
import {InvestmentDto} from '../dto/investment-dto';

export class InvestmentService {
  private investmentRepository: InvestmentRepository;
  userId: string;
  sequelize: Sequelize;

  constructor(userId: string, sequelize: Sequelize) {
    this.userId = userId;
    this.sequelize = sequelize;
    this.investmentRepository = new InvestmentRepository(userId, sequelize);
  }

  async createInvestmentRecord(input: InvestmentRecordInput): Promise<InvestmentDto> {
    const { amount, udiValue, purchasedOn } = input;
    const calculatedUdiValue = udiValue ?? Number((await this.fetchUdiValue()).dato)
    const totalOfUdis = amount / calculatedUdiValue;

    return await this.investmentRepository.createInvestmentRecord({
      amount,
      udiValue: calculatedUdiValue,
      udiAmount: totalOfUdis,
      purchasedOn,
    })
  }

  async getAllInvestmentRecords(): Promise<InvestmentDto[]> {
    const investmentFee = await this.investmentRepository.getInvestmentFee(1)
    const investments = await this.investmentRepository.getAllInvestmentRecords();

    if (!investmentFee && investments.length > 0) {
      throw new GraphQLError('Investment fee record not found', {
        extensions: { code: 'NOT_FOUND', http: { status: 404 } },
      });
    }

    return investments.map((investment) => (
      {
        ...investment,
        fee: investmentFee.udiCommission,
        conversion: investment.udiValue * investmentFee.monthlyBonus,
        feeConversion: investment.udiValue * investmentFee.udiCommission,
        monthlyBonus: investmentFee.monthlyBonus,
        udiCommission: investmentFee.udiCommission,
      }
    ))
  }

  async calculateInvestmentDetails() {
    const investmentsPromise = this.getAllInvestmentRecords();
    const udiValuePromise = this.fetchUdiValue();

    const [investments, udiValue] = await Promise.all([investmentsPromise, udiValuePromise]);

    const totalSpent = investments.reduce((prev, investment) => {
      return investment.amount + prev
    }, 0);
    const totalOfUdis = investments.reduce((prev, investment) => {
      return prev + investment.udiAmount
    }, 0);
    const conversion = totalOfUdis * Number(udiValue.dato);
    const financialReturn = conversion - totalSpent;

    return {
      totalSpent,
      totalOfUdis,
      udiValue: udiValue.dato,
      financialReturn,
      conversion,
    }
  }

  async fetchUdiValue(): Promise<UdiDatosResponse> {
    const result = (await fetchTodayUdiValue()).bmx.series[0].datos[0]
    return {
      dato: result.dato,
      fecha: result.fecha
    }
  }
}