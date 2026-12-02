import { Module } from "@nestjs/common";
import { TelephonyModule } from "../telephony/telephony.module";
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";

@Module({ imports: [TelephonyModule], controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
