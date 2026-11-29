import { Module } from '@nestjs/common';
import { CargosController } from './cargos.controller.js';
import { CargosService } from './cargos.service.js';

@Module({
  controllers: [CargosController],
  providers: [CargosService],
  exports: [CargosService],
})
export class CargosModule {}
