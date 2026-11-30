-- DropForeignKey
ALTER TABLE `Booking` DROP FOREIGN KEY `Booking_roomId_fkey`;

-- AlterTable
ALTER TABLE `Room` ADD COLUMN `archivedAt` DATETIME(3) NULL,
    ADD COLUMN `facilities` JSON NULL,
    ADD COLUMN `imageUrl` VARCHAR(191) NULL,
    ADD COLUMN `isArchived` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `status` ENUM('AVAILABLE', 'UNAVAILABLE', 'MAINTENANCE') NOT NULL DEFAULT 'AVAILABLE',
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- CreateIndex
CREATE INDEX `Room_type_isArchived_status_idx` ON `Room`(`type`, `isArchived`, `status`);

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `Room`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

