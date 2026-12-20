import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { PortsModule } from './ports/ports.module.js';
import { CargosModule } from './cargos/cargos.module.js';
import { ShipsModule } from './ships/ships.module.js';
import { AuctionsModule } from './auctions/auctions.module.js';
import { BidsModule } from './bids/bids.module.js';
import { DealsModule } from './deals/deals.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { OptimizerModule } from './optimizer/optimizer.module.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UsersModule,
    PortsModule,
    CargosModule,
    ShipsModule,
    AuctionsModule,
    BidsModule,
    DealsModule,
    MessagesModule,
    OptimizerModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
