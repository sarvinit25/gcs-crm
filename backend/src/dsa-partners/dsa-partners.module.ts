import { Module } from "@nestjs/common";
import { DsaPartnersController } from "./dsa-partners.controller";
import { DsaPartnersService } from "./dsa-partners.service";

@Module({ controllers: [DsaPartnersController], providers: [DsaPartnersService] })
export class DsaPartnersModule {}
