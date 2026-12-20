import { Module } from '@nestjs/common';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { OptimizerModule } from '../optimizer/optimizer.module.js';
import { CargosController } from './cargos.controller.js';
import { CargosService } from './cargos.service.js';

@Module({
  imports: [AuctionsModule, OptimizerModule],
  controllers: [CargosController],
  providers: [CargosService],
  exports: [CargosService],
})
export class CargosModule {}
