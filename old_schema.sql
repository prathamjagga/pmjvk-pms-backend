-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: localhost    Database: pmjvk_db
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `action_logs`
--

DROP TABLE IF EXISTS `action_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `action_logs` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `username` varchar(255) DEFAULT NULL,
  `project_id` varchar(100) DEFAULT NULL,
  `action` text NOT NULL,
  `created_at` datetime NOT NULL,
  `details` text DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=83 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `action_logs`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `action_logs` WRITE;
/*!40000 ALTER TABLE `action_logs` DISABLE KEYS */;
INSERT INTO `action_logs` VALUES (1,6,'Bihar','BRED20160428','Processed unit update/insert for unit ID: BRED20160428/1','2025-08-25 16:02:41','{\"project_id\":\"BRED20160428\",\"no_of_units_completed\":\"40\",\"no_of_units_work_in_progress\":\"0\",\"no_of_units_not_started\":\"0\",\"no_of_units_functional\":\"0\",\"no_of_units_tobedropped\":\"2\",\"financial_year\":\"2025-26\"}');
/*!40000 ALTER TABLE `action_logs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `all_physical_progress_till_01052025`
--

DROP TABLE IF EXISTS `all_physical_progress_till_01052025`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `all_physical_progress_till_01052025` (
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` decimal(54,0) DEFAULT NULL,
  `centralshare` decimal(59,5) DEFAULT NULL,
  `stateshare` decimal(59,5) DEFAULT NULL,
  `total_cost` decimal(59,5) DEFAULT NULL,
  `total_central_release` decimal(56,6) DEFAULT NULL,
  `total_state_release` decimal(56,6) DEFAULT NULL,
  `total_expenditure` decimal(56,6) DEFAULT NULL,
  `total_unspent_balance` decimal(57,6) DEFAULT NULL,
  `total_uc_pending` decimal(47,0) DEFAULT NULL,
  `completed_units` decimal(54,0) DEFAULT NULL,
  `droped_unit` decimal(54,0) DEFAULT NULL,
  `new_drop` decimal(54,0) DEFAULT NULL,
  `new_drop_updated_at` timestamp NULL DEFAULT NULL,
  `new_drop_updated_by` int(11) DEFAULT NULL,
  `wip_units` decimal(54,0) DEFAULT NULL,
  `not_started_units` decimal(54,0) DEFAULT NULL,
  `functional_units` decimal(54,0) DEFAULT NULL,
  `not_functional_units` decimal(54,0) DEFAULT NULL,
  `total_mount_urrendered` decimal(56,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `all_physical_progress_till_01052025`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `all_physical_progress_till_01052025` WRITE;
/*!40000 ALTER TABLE `all_physical_progress_till_01052025` DISABLE KEYS */;
INSERT INTO `all_physical_progress_till_01052025` VALUES ('2008-09',138490,75405.18806,10731.77189,86137.47000,78614.032432,8523.684726,63904.331669,14709.700763,NULL,75103,8270,2,'2025-10-07 17:32:47',921,857,54,53127,55,1591.57);
/*!40000 ALTER TABLE `all_physical_progress_till_01052025` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `an_user_token`
--

DROP TABLE IF EXISTS `an_user_token`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `an_user_token` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `device_id` varchar(80) DEFAULT NULL,
  `user_token` varchar(300) DEFAULT NULL,
  `app_version` varchar(8) DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_on` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_user_token_an_users_fk` (`updated_by`),
  CONSTRAINT `cms_user_token_an_users_fk` FOREIGN KEY (`updated_by`) REFERENCES `cms_users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `an_user_token`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `an_user_token` WRITE;
/*!40000 ALTER TABLE `an_user_token` DISABLE KEYS */;
/*!40000 ALTER TABLE `an_user_token` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `captcha`
--

DROP TABLE IF EXISTS `captcha`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `captcha` (
  `captcha_id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `captcha_time` int(10) unsigned NOT NULL,
  `ip_address` varchar(45) NOT NULL,
  `word` varchar(20) NOT NULL,
  PRIMARY KEY (`captcha_id`),
  KEY `word` (`word`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `captcha`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `captcha` WRITE;
/*!40000 ALTER TABLE `captcha` DISABLE KEYS */;
/*!40000 ALTER TABLE `captcha` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_banner_img`
--

DROP TABLE IF EXISTS `cms_banner_img`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_banner_img` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `url_page` varchar(255) DEFAULT NULL,
  `title` varchar(500) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `file_path` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` tinyint(4) DEFAULT NULL,
  `deleted_at` int(11) DEFAULT NULL,
  `is_archieve` tinyint(4) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=371 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci ROW_FORMAT=DYNAMIC;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_banner_img`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_banner_img` WRITE;
/*!40000 ALTER TABLE `cms_banner_img` DISABLE KEYS */;
INSERT INTO `cms_banner_img` VALUES (324,NULL,'Model Residential School, Barpeta, Assam',NULL,'1669623578banner_image_path_banner11.jpg',1,'2023-01-23 06:28:14',848,127,NULL,0);
/*!40000 ALTER TABLE `cms_banner_img` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_categories`
--

DROP TABLE IF EXISTS `cms_categories`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_categories` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `categories_name` varchar(255) DEFAULT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `parent_category` int(11) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_categories_role_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_categories_role_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_categories`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_categories` WRITE;
/*!40000 ALTER TABLE `cms_categories` DISABLE KEYS */;
/*!40000 ALTER TABLE `cms_categories` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_news`
--

DROP TABLE IF EXISTS `cms_news`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_news` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `cms_categories_id` bigint(20) DEFAULT NULL,
  `cms_tags_id` bigint(20) DEFAULT NULL,
  `title` varchar(500) DEFAULT NULL,
  `url` varchar(500) DEFAULT NULL,
  `news_content` text DEFAULT NULL,
  `publication_date` timestamp NULL DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_news_cms_categories_fk` (`cms_categories_id`),
  KEY `cms_news_cms_tags_fk` (`cms_tags_id`),
  KEY `cms_news_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_news_cms_categories_fk` FOREIGN KEY (`cms_categories_id`) REFERENCES `cms_categories` (`id`),
  CONSTRAINT `cms_news_cms_tags_fk` FOREIGN KEY (`cms_tags_id`) REFERENCES `cms_tags` (`id`),
  CONSTRAINT `cms_news_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_news`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_news` WRITE;
/*!40000 ALTER TABLE `cms_news` DISABLE KEYS */;
/*!40000 ALTER TABLE `cms_news` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_news_events`
--

DROP TABLE IF EXISTS `cms_news_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_news_events` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `title` varchar(500) DEFAULT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `events_location` varchar(500) DEFAULT NULL,
  `events_pdf` varchar(500) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_news_events_cms_users_fk` (`created_by`),
  KEY `cms_news_events_ref_status_fk` (`ref_status_id`)
) ENGINE=InnoDB AUTO_INCREMENT=689 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_news_events`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_news_events` WRITE;
/*!40000 ALTER TABLE `cms_news_events` DISABLE KEYS */;
INSERT INTO `cms_news_events` VALUES (688,'Revised procedure for release of funds under Pradhan Mantri Jan Vikas karyakram (PMJVK) - guidelines for incurring expenditure from the SNA account by the States/UTs.','revised-procedure-for-release-of-funds-under-pradhan-mantri-jan-vikas-karyakram-pmjvk-guidelines-for-incurring-expenditure-from-the-sna-account-by-the-statesuts','pRevised procedure for release of funds under Pradhan Mantri Jan Vikas karyakram (PMJVK) - guidelines for incurring expenditure from the SNA account by the States/UTs.Revised procedure for release of funds under Pradhan Mantri Jan Vikas karyakram (PMJVK) - guidelines for incurring expenditure from the SNA account by the States/UTs./p','PMJVK','',1,1,'2023-03-29 12:15:32',848,'2023-05-23 11:18:30',NULL);
/*!40000 ALTER TABLE `cms_news_events` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_news_events_categories`
--

DROP TABLE IF EXISTS `cms_news_events_categories`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_news_events_categories` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `cms_categories_id` bigint(20) DEFAULT NULL,
  `cms_news_events_id` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_news_events_categories_cms_categories_fk` (`cms_categories_id`),
  KEY `cms_news_events_categories_cms_news_events_fk` (`cms_news_events_id`),
  CONSTRAINT `cms_news_events_categories_cms_categories_fk` FOREIGN KEY (`cms_categories_id`) REFERENCES `cms_categories` (`id`),
  CONSTRAINT `cms_news_events_categories_cms_news_events_fk` FOREIGN KEY (`cms_news_events_id`) REFERENCES `cms_news_events` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_news_events_categories`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_news_events_categories` WRITE;
/*!40000 ALTER TABLE `cms_news_events_categories` DISABLE KEYS */;
/*!40000 ALTER TABLE `cms_news_events_categories` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_news_events_comments`
--

DROP TABLE IF EXISTS `cms_news_events_comments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_news_events_comments` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `cms_news_events_id` bigint(20) DEFAULT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `cms_comments_users_id` bigint(20) DEFAULT NULL,
  `email` varchar(191) DEFAULT NULL,
  `mobile` varchar(15) DEFAULT NULL,
  `user_comments` text DEFAULT NULL,
  `comments_sr_no` int(11) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_news_events_comments_cms_news_events_fk` (`cms_news_events_id`),
  KEY `cms_news_events_comments_cms_users_fk` (`cms_comments_users_id`),
  KEY `cms_news_events_comments_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_news_events_comments_cms_news_events_fk` FOREIGN KEY (`cms_news_events_id`) REFERENCES `cms_news_events` (`id`),
  CONSTRAINT `cms_news_events_comments_cms_users_fk` FOREIGN KEY (`cms_comments_users_id`) REFERENCES `cms_users` (`id`),
  CONSTRAINT `cms_news_events_comments_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_news_events_comments`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_news_events_comments` WRITE;
/*!40000 ALTER TABLE `cms_news_events_comments` DISABLE KEYS */;
/*!40000 ALTER TABLE `cms_news_events_comments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_pages`
--

DROP TABLE IF EXISTS `cms_pages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_pages` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `menu_id` bigint(20) DEFAULT NULL,
  `sub_menu_id` bigint(20) DEFAULT NULL,
  `main_page_id` bigint(20) NOT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `title` varchar(500) DEFAULT NULL,
  `body` text DEFAULT NULL,
  `ref_status_id` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=211 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_pages`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_pages` WRITE;
/*!40000 ALTER TABLE `cms_pages` DISABLE KEYS */;
INSERT INTO `cms_pages` VALUES (1,0,0,0,'about-us','About Us','<h2>About Pradhan Mantri Jan Vikas Karyakram(PMJVK)</h2>\r\n\r\n<p>Pradhan Mantri Jan Vikas Karyakram(PMJVK) is a Scheme designed to address the development deficits of the identified Minority Concentration Areas. Prior to PMJVK, the Ministry implemented Multi-sectoral Development Programme since 2008-09. The areas of implementation, under PMJVK, have been identified on the basis of minority population and socio-economic and basic amenities data of Census 2011 and will be known as Minority Concentration Areas. 870 MCBs, 321 MCTs and 109 MCDs Hqs which are backward, have been identified.</p>\r\n\r\n<p>PMJVK will continue to support the State/UTs in creating infrastructure to improve the quality of life of people and reduce the imbalances in the identified minority concentration areas to be at par with the rest of the country. To further strengthen the programme and ensure the benefit reaches the intended beneficiaries, project proposals will also be accepted from Central Government Departments/Organizations, Central Public Sector Enterprises/Undertakings, Central/State Universities and Armed Police Forces, apart from the State/UT governments.</p>\r\n\r\n<p>Under PMJVK, 80% of the resources would be utilized for projects related to education, health and skill development of which at least 33-40% will be earmarked for creation of assets/facilities for women/girls.</p>\r\n\r\n<p>The detailed guidelines and identified areas for implementation of PMJVK are available at <a href=\"http://www.minorityaffairs.gov.in/\">www.minorityaffairs.gov.in</a></p>\r\n',1,1,'2023-02-17 10:02:29',1,'2022-11-07 06:06:04',NULL);
/*!40000 ALTER TABLE `cms_pages` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_photos_videos_categories`
--

DROP TABLE IF EXISTS `cms_photos_videos_categories`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_photos_videos_categories` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `title` varchar(500) DEFAULT NULL,
  `category_type` smallint(6) DEFAULT NULL,
  `is_archive` tinyint(4) DEFAULT 0,
  `parent_category` int(11) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `is_archieve` tinyint(4) DEFAULT 0,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_photos_videos_categories_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_photos_videos_categories_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_photos_videos_categories`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_photos_videos_categories` WRITE;
/*!40000 ALTER TABLE `cms_photos_videos_categories` DISABLE KEYS */;
INSERT INTO `cms_photos_videos_categories` VALUES (1,'PMJVK Project gallery',1,0,2,1,0,1,'2022-08-01 06:50:46',1,'2022-08-01 06:50:46',NULL);
/*!40000 ALTER TABLE `cms_photos_videos_categories` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_photos_videos_galleries`
--

DROP TABLE IF EXISTS `cms_photos_videos_galleries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_photos_videos_galleries` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `cms_photos_videos_categories_id` bigint(20) DEFAULT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `title` varchar(500) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `desc` varchar(500) DEFAULT NULL,
  `gallery_type` tinyint(4) DEFAULT NULL,
  `file_path` varchar(255) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` tinyint(4) DEFAULT NULL,
  `is_archieve` tinyint(4) DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `cms_photos_videos_galleries_cms_photos_videos_categories_fk` (`cms_photos_videos_categories_id`),
  KEY `cms_photos_videos_galleries_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_photos_videos_galleries_cms_photos_videos_categories_fk` FOREIGN KEY (`cms_photos_videos_categories_id`) REFERENCES `cms_photos_videos_categories` (`id`),
  CONSTRAINT `cms_photos_videos_galleries_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=269 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_photos_videos_galleries`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_photos_videos_galleries` WRITE;
/*!40000 ALTER TABLE `cms_photos_videos_galleries` DISABLE KEYS */;
INSERT INTO `cms_photos_videos_galleries` VALUES (250,NULL,NULL,'1',19,'Boys Hostel (60 Bedded), South 24 Parganas District \r\n',NULL,'1751965352gallery_image_path-1675249024gallery_image_path-1669702176gallery_image_path-footer-gallery-3.png',NULL,848,'2023-05-17 10:32:44',848,NULL,NULL,0);
/*!40000 ALTER TABLE `cms_photos_videos_galleries` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_tags`
--

DROP TABLE IF EXISTS `cms_tags`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_tags` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `tags_name` varchar(255) DEFAULT NULL,
  `slug` varchar(255) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_tags_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_tags_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_tags`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_tags` WRITE;
/*!40000 ALTER TABLE `cms_tags` DISABLE KEYS */;
/*!40000 ALTER TABLE `cms_tags` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cms_users`
--

DROP TABLE IF EXISTS `cms_users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `cms_users` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_name` varchar(255) DEFAULT NULL,
  `father_name` varchar(191) DEFAULT NULL,
  `gender` varchar(15) DEFAULT NULL,
  `medical_college` varchar(191) DEFAULT NULL,
  `address` varchar(255) DEFAULT NULL,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `mobile` varchar(15) DEFAULT NULL,
  `email` varchar(191) DEFAULT NULL,
  `email_verified_at` timestamp NULL DEFAULT NULL,
  `otp` int(11) DEFAULT NULL,
  `user_password` varchar(191) DEFAULT NULL,
  `remember_token` varchar(191) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `ref_roles_id` bigint(20) DEFAULT NULL,
  `ref_category_id` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  `date_of_birth` date DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `pincode` int(11) DEFAULT NULL,
  `image` varchar(255) DEFAULT NULL,
  `user_type` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `cms_users_msdp_state_fk` (`msdp_state_id`),
  KEY `cms_users_msdp_district_fk` (`msdp_district_id`),
  KEY `cms_users_ref_category_fk` (`ref_category_id`),
  KEY `cms_users_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `cms_users_msdp_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `cms_users_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`),
  CONSTRAINT `cms_users_ref_category_fk` FOREIGN KEY (`ref_category_id`) REFERENCES `ref_category` (`id`),
  CONSTRAINT `cms_users_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cms_users`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `cms_users` WRITE;
/*!40000 ALTER TABLE `cms_users` DISABLE KEYS */;
INSERT INTO `cms_users` VALUES (1,'Admin',NULL,NULL,NULL,NULL,1,464,NULL,'admin@admin.com','2022-07-25 04:24:42',NULL,'da1bf91058acdac746775d323f9618ceeb9399167b066a238d3cf1238119cae4','ctUGtCXCbMJ9NToHoPBBWHBmNVzjIzpiFzkhFolbCOkIi7qog7IPgWqDi4Kp',NULL,1,NULL,NULL,NULL,NULL,'2022-07-25 04:23:23',NULL,NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `cms_users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `current_physical_progress`
--

DROP TABLE IF EXISTS `current_physical_progress`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `current_physical_progress` (
  `state_code` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` decimal(32,0) DEFAULT NULL,
  `centralshare` decimal(37,5) DEFAULT NULL,
  `stateshare` decimal(37,5) DEFAULT NULL,
  `total_cost` decimal(37,5) DEFAULT NULL,
  `total_central_release` decimal(34,6) DEFAULT NULL,
  `total_state_release` decimal(34,6) DEFAULT NULL,
  `total_expenditure` decimal(34,6) DEFAULT NULL,
  `total_unspent_balance` decimal(35,6) DEFAULT NULL,
  `total_uc_pending` decimal(25,0) DEFAULT NULL,
  `completed_units` decimal(32,0) DEFAULT NULL,
  `droped_unit` decimal(32,0) DEFAULT NULL,
  `wip_units` decimal(32,0) DEFAULT NULL,
  `not_started_units` decimal(32,0) DEFAULT NULL,
  `functional_units` decimal(32,0) DEFAULT NULL,
  `not_functional_units` decimal(32,0) DEFAULT NULL,
  `total_mount_urrendered` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `current_physical_progress`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `current_physical_progress` WRITE;
/*!40000 ALTER TABLE `current_physical_progress` DISABLE KEYS */;
INSERT INTO `current_physical_progress` VALUES ('1','2015-16',19,214.08302,23.78699,237.87000,141.448500,0.000000,107.041500,34.407000,NULL,3,4,12,4,NULL,NULL,0.00);
/*!40000 ALTER TABLE `current_physical_progress` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `darpan_state_wise_data`
--

DROP TABLE IF EXISTS `darpan_state_wise_data`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `darpan_state_wise_data` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `mcode` int(11) DEFAULT NULL,
  `State_Code` int(11) DEFAULT NULL,
  `District_Code` int(11) DEFAULT NULL,
  `teh_code` int(11) DEFAULT 0,
  `blk_code` int(11) DEFAULT 0,
  `sector_code` int(11) DEFAULT NULL,
  `gp_code` int(11) DEFAULT 0,
  `vill_code` int(11) DEFAULT 0,
  `dept_code` int(11) DEFAULT NULL,
  `Project_Code` int(11) DEFAULT NULL,
  `cnt1` decimal(18,5) DEFAULT 0.00000,
  `cnt2` decimal(18,5) DEFAULT 0.00000,
  `cnt3` decimal(18,5) DEFAULT 0.00000,
  `cnt4` decimal(18,5) DEFAULT 0.00000,
  `cnt5` decimal(18,5) DEFAULT 0.00000,
  `dataportmode` varchar(2) DEFAULT NULL,
  `modedesc` int(11) DEFAULT NULL,
  `data_lvl_code` int(11) DEFAULT NULL,
  `yr` int(11) DEFAULT NULL,
  `mnth` int(11) DEFAULT NULL,
  `datadt` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=39 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `darpan_state_wise_data`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `darpan_state_wise_data` WRITE;
/*!40000 ALTER TABLE `darpan_state_wise_data` DISABLE KEYS */;
INSERT INTO `darpan_state_wise_data` VALUES (1,0,2,NULL,0,0,0,0,0,0,0,66.00000,1.98000,1.78200,0.19800,0.00000,'7',0,2,1970,1,'2024-03-07 00:00:00','2024-09-25 05:32:23');
/*!40000 ALTER TABLE `darpan_state_wise_data` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `darpan_state_wise_data_log`
--

DROP TABLE IF EXISTS `darpan_state_wise_data_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `darpan_state_wise_data_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `mcode` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `sec_code` int(11) DEFAULT NULL,
  `dept_code` int(11) DEFAULT NULL,
  `project_code` int(11) DEFAULT NULL,
  `Req_Start_dt` datetime DEFAULT NULL,
  `Req_End_dt` datetime DEFAULT NULL,
  `Msg` varchar(1000) DEFAULT NULL,
  `Datadt_f` date DEFAULT NULL,
  `Datadt_t` date DEFAULT NULL,
  `Status` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=989 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `darpan_state_wise_data_log`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `darpan_state_wise_data_log` WRITE;
/*!40000 ALTER TABLE `darpan_state_wise_data_log` DISABLE KEYS */;
INSERT INTO `darpan_state_wise_data_log` VALUES (1,0,2,0,0,0,'2024-01-01 00:01:00','2024-03-15 00:03:00','','2024-09-25','2024-09-25',1);
/*!40000 ALTER TABLE `darpan_state_wise_data_log` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `line_ministry`
--

DROP TABLE IF EXISTS `line_ministry`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `line_ministry` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `created` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `line_ministry`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `line_ministry` WRITE;
/*!40000 ALTER TABLE `line_ministry` DISABLE KEYS */;
INSERT INTO `line_ministry` VALUES (1,'Department of School Education & Literacy, MHRD','');
/*!40000 ALTER TABLE `line_ministry` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `localbody_temp`
--

DROP TABLE IF EXISTS `localbody_temp`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `localbody_temp` (
  `localBodyCode` int(11) DEFAULT NULL,
  `localBodyNameEnglish` varchar(200) DEFAULT NULL,
  `localBodyTypeName` varchar(200) DEFAULT NULL,
  `stateCode` int(11) DEFAULT NULL,
  `districtCode` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `localbody_temp`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `localbody_temp` WRITE;
/*!40000 ALTER TABLE `localbody_temp` DISABLE KEYS */;
INSERT INTO `localbody_temp` VALUES (248178,'Kargil','Municipality',37,6);
/*!40000 ALTER TABLE `localbody_temp` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `migrations`
--

DROP TABLE IF EXISTS `migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `migrations` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `migration` varchar(255) DEFAULT NULL,
  `batch` int(11) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `migrations`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `migrations` WRITE;
/*!40000 ALTER TABLE `migrations` DISABLE KEYS */;
/*!40000 ALTER TABLE `migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ministry_scheme`
--

DROP TABLE IF EXISTS `ministry_scheme`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ministry_scheme` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `line_ministry_id` int(11) NOT NULL,
  `created` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ministry_scheme`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ministry_scheme` WRITE;
/*!40000 ALTER TABLE `ministry_scheme` DISABLE KEYS */;
INSERT INTO `ministry_scheme` VALUES (1,'Rashtriya Madhyamik Shiksha Parishad (RMSA)',1,'');
/*!40000 ALTER TABLE `ministry_scheme` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_activity_log`
--

DROP TABLE IF EXISTS `msdp_activity_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_activity_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_type` int(11) DEFAULT NULL COMMENT '2=>State,3=>Central',
  `user_id` bigint(20) DEFAULT NULL,
  `cent_id` bigint(20) DEFAULT NULL,
  `msdp_state_id` bigint(20) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `title` varchar(255) DEFAULT NULL,
  `module_name` varchar(255) DEFAULT NULL,
  `no_projects` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT 0,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `ip_address` varchar(255) DEFAULT NULL,
  `remark` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=70 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_activity_log`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_activity_log` WRITE;
/*!40000 ALTER TABLE `msdp_activity_log` DISABLE KEYS */;
INSERT INTO `msdp_activity_log` VALUES (1,2,12,NULL,30,5,'Final Submit By State','Final Submit By State','1',12,'2025-01-31 05:29:11',0,NULL,NULL,NULL,'Final Submit By State',1);
/*!40000 ALTER TABLE `msdp_activity_log` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_autonomous_district_councils`
--

DROP TABLE IF EXISTS `msdp_autonomous_district_councils`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_autonomous_district_councils` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `district_code` int(11) DEFAULT NULL,
  `msdp_local_body_type_id` int(11) DEFAULT NULL,
  `local_body_code` int(11) DEFAULT NULL,
  `local_body_name` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0 COMMENT '1=> Yes, 0=>No',
  PRIMARY KEY (`id`),
  KEY `msdp_autonomous_district_councils_msdp_local_body_type_fk` (`msdp_local_body_type_id`),
  KEY `msdp_autonomous_district_councils_msdp_district_fk` (`msdp_district_id`),
  KEY `msdp_autonomous_district_councils_msdp_state_fk` (`msdp_state_id`),
  KEY `msdp_autonomous_district_councils_msdp_users_fk` (`created_by`),
  CONSTRAINT `msdp_autonomous_district_councils_msdp_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `msdp_autonomous_district_councils_msdp_local_body_type_fk` FOREIGN KEY (`msdp_local_body_type_id`) REFERENCES `msdp_local_body_type` (`id`),
  CONSTRAINT `msdp_autonomous_district_councils_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`),
  CONSTRAINT `msdp_autonomous_district_councils_msdp_users_fk` FOREIGN KEY (`created_by`) REFERENCES `msdp_users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_autonomous_district_councils`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_autonomous_district_councils` WRITE;
/*!40000 ALTER TABLE `msdp_autonomous_district_councils` DISABLE KEYS */;
INSERT INTO `msdp_autonomous_district_councils` VALUES (1,22,227,14,253,5,254933,'Chandel District Council',1,'2022-06-29 10:38:01',0);
/*!40000 ALTER TABLE `msdp_autonomous_district_councils` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_block`
--

DROP TABLE IF EXISTS `msdp_block`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_block` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `block_code` int(11) DEFAULT NULL,
  `block_name` varchar(255) DEFAULT NULL,
  `abp_code` varchar(10) DEFAULT NULL,
  `total_minority_population` int(11) DEFAULT NULL,
  `total_miniority_percantage` varchar(255) DEFAULT NULL,
  `muslims_population` int(11) DEFAULT NULL,
  `christians_population` int(11) DEFAULT NULL,
  `sikhs_population` int(11) DEFAULT NULL,
  `buddhists_population` int(11) DEFAULT NULL,
  `jains_population` int(11) DEFAULT NULL,
  `type` int(11) DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0 COMMENT '1=> Yes, 0=>No',
  PRIMARY KEY (`id`),
  KEY `msdp_block_msdp_state_fk` (`msdp_state_id`),
  KEY `msdp_block_msdp_district_fk` (`msdp_district_id`),
  CONSTRAINT `msdp_block_msdp_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `msdp_block_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8293 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_block`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_block` WRITE;
/*!40000 ALTER TABLE `msdp_block` DISABLE KEYS */;
INSERT INTO `msdp_block` VALUES (1,15,695,1,1,1,'ACHABAL',NULL,0,'0',0,0,0,0,0,1,0);
/*!40000 ALTER TABLE `msdp_block` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_block_old`
--

DROP TABLE IF EXISTS `msdp_block_detail`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_block_detail` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_code` int(11) NOT NULL,
  `disct_code` int(11) NOT NULL,
  `block_code` int(11) NOT NULL,
  `block_name` varchar(255) NOT NULL,
  `total_minority_population` int(11) NOT NULL,
  `total_miniority_percantage` varchar(255) NOT NULL,
  `muslims_population` int(11) NOT NULL,
  `christians_population` int(11) NOT NULL,
  `sikhs_population` int(11) NOT NULL,
  `buddhists_population` int(11) NOT NULL,
  `jains_population` int(11) NOT NULL,
  `type` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=797 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_block_detail`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_block_detail` WRITE;
/*!40000 ALTER TABLE `msdp_block_detail` DISABLE KEYS */;
INSERT INTO `msdp_block_detail` VALUES (1,5,67,85,'Bajpur',59432,'43.26',0,0,0,0,0,1);
/*!40000 ALTER TABLE `msdp_block_detail` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_budget_head`
--

DROP TABLE IF EXISTS `msdp_budget_head`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_budget_head` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `major_head` varchar(225) NOT NULL,
  `minor_head` varchar(225) NOT NULL,
  `head_title` varchar(255) NOT NULL,
  `ref_id` int(11) NOT NULL,
  `is_created` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=23 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_budget_head`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_budget_head` WRITE;
/*!40000 ALTER TABLE `msdp_budget_head` DISABLE KEYS */;
INSERT INTO `msdp_budget_head` VALUES (1,'2225','','Welfare of Scheduled Castes, Scheduled Tribes, Other backward Classes and Minorities',0,'2019-05-10 10:29:12',0);
/*!40000 ALTER TABLE `msdp_budget_head` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_budget_table`
--

DROP TABLE IF EXISTS `msdp_budget_table`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_budget_table` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `budget_year` varchar(200) NOT NULL,
  `budget_class` varchar(200) NOT NULL,
  `minor_budget_class` varchar(200) NOT NULL,
  `budget` varchar(200) NOT NULL,
  `created` varchar(200) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=52 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_budget_table`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_budget_table` WRITE;
/*!40000 ALTER TABLE `msdp_budget_table` DISABLE KEYS */;
INSERT INTO `msdp_budget_table` VALUES (34,'2019-2020','1','2','300000000','1555497484');
/*!40000 ALTER TABLE `msdp_budget_table` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_checkbox_store`
--

DROP TABLE IF EXISTS `msdp_checkbox_store`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_checkbox_store` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `project_id` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8570 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_checkbox_store`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_checkbox_store` WRITE;
/*!40000 ALTER TABLE `msdp_checkbox_store` DISABLE KEYS */;
INSERT INTO `msdp_checkbox_store` VALUES (13,30,20879);
/*!40000 ALTER TABLE `msdp_checkbox_store` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_counter`
--

DROP TABLE IF EXISTS `msdp_counter`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_counter` (
  `VisID` int(11) NOT NULL AUTO_INCREMENT,
  `VisIP` varchar(15) NOT NULL,
  `VisRef` varchar(255) DEFAULT NULL,
  `VisUrl` varchar(255) NOT NULL,
  `VisDate` varchar(30) NOT NULL,
  `VisAgent` varchar(255) NOT NULL,
  UNIQUE KEY `VisID` (`VisID`)
) ENGINE=InnoDB AUTO_INCREMENT=71379 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_counter`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_counter` WRITE;
/*!40000 ALTER TABLE `msdp_counter` DISABLE KEYS */;
INSERT INTO `msdp_counter` VALUES (1,'180.151.3.98','','/msdp/home','1515137633','Mozilla/5.0 (Windows NT 6.3; WOW64; rv:51.0) Gecko/20100101 Firefox/51.0');
/*!40000 ALTER TABLE `msdp_counter` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_district`
--

DROP TABLE IF EXISTS `msdp_district`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_district` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `disct_code_old` int(11) DEFAULT NULL,
  `disc_name` varchar(255) DEFAULT NULL,
  `adp_code` varchar(10) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `total_minority_population` int(11) DEFAULT NULL,
  `muslims_population` int(11) DEFAULT NULL,
  `total_miniority_percantage` decimal(10,2) DEFAULT NULL,
  `christians_population` int(11) DEFAULT NULL,
  `sikhs_population` int(11) DEFAULT NULL,
  `buddhists_population` int(11) DEFAULT NULL,
  `jains_population` int(11) DEFAULT NULL,
  `type` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `msdp_district_msdp_state_fk` (`msdp_state_id`),
  CONSTRAINT `msdp_district_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=969 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_district`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_district` WRITE;
/*!40000 ALTER TABLE `msdp_district` DISABLE KEYS */;
INSERT INTO `msdp_district` VALUES (1,14,16,23,'CHAMBAh1hih1',NULL,2,519080,NULL,7.43,NULL,NULL,NULL,NULL,5);
/*!40000 ALTER TABLE `msdp_district` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_district_releasefund`
--

DROP TABLE IF EXISTS `msdp_district_releasefund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_district_releasefund` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `proje_id` int(11) NOT NULL,
  `state` int(11) NOT NULL,
  `district` int(11) NOT NULL,
  `installment_amount` varchar(200) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `release_date` varchar(50) NOT NULL,
  `remarks` varchar(200) NOT NULL,
  `sansaction_copy` varchar(200) NOT NULL,
  `total_amount` varchar(200) NOT NULL,
  `installment_cost` varchar(200) NOT NULL,
  `amount` varchar(200) NOT NULL,
  `agency_name` varchar(200) NOT NULL,
  `type` varchar(200) NOT NULL DEFAULT 'A',
  `created` varchar(200) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_district_releasefund`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_district_releasefund` WRITE;
/*!40000 ALTER TABLE `msdp_district_releasefund` DISABLE KEYS */;
INSERT INTO `msdp_district_releasefund` VALUES (1,40,5,60,'10000',1,'08/28/2018','Agency','1535448218sansaction_copy 1.pdf','','11000','1500000','Bijnor Agency','A','1535367426');
/*!40000 ALTER TABLE `msdp_district_releasefund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_drop_unit`
--

DROP TABLE IF EXISTS `msdp_drop_unit`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_drop_unit` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `state_code` int(11) DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `project_id` varchar(150) DEFAULT NULL,
  `unit_id` varchar(150) DEFAULT NULL,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `no_of_units_completed` int(11) DEFAULT NULL,
  `no_of_units_work_in_progress` int(11) DEFAULT NULL,
  `no_of_units_not_started` int(11) DEFAULT NULL,
  `no_of_units_drop` int(11) DEFAULT NULL,
  `dropped_unit` int(11) DEFAULT NULL,
  `dropUnit` int(11) DEFAULT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `slc_approval` int(11) DEFAULT NULL,
  `slc_meeting_date` varchar(25) DEFAULT NULL,
  `attached_doc` varchar(255) DEFAULT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `ministry_remarks` varchar(255) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  `status` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=32 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_drop_unit`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_drop_unit` WRITE;
/*!40000 ALTER TABLE `msdp_drop_unit` DISABLE KEYS */;
INSERT INTO `msdp_drop_unit` VALUES (2,20,14239,'JHSK20100031','JHSK20100031/1',392340,0,0,1,NULL,0,1,'yxz',1,'01-12-2023','1bc03d3f8174553b1e7b5e60438d9166.pdf','abc','Ok','2023-12-01 16:16:57',871,'2024-06-10 14:04:19',871,0,1);
/*!40000 ALTER TABLE `msdp_drop_unit` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_expenditure_details`
--

DROP TABLE IF EXISTS `msdp_expenditure_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_expenditure_details` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` int(11) NOT NULL,
  `state` int(11) NOT NULL,
  `district` int(11) NOT NULL,
  `budget_class` int(11) NOT NULL,
  `sanction_no` varchar(250) NOT NULL,
  `fc_year` varchar(250) NOT NULL,
  `buget_provision` varchar(250) NOT NULL,
  `released_date` tinytext NOT NULL,
  `amount_released` varchar(250) NOT NULL,
  `installment_status` varchar(250) NOT NULL,
  `balance_available` int(11) NOT NULL,
  `expinditure_till_date` varchar(250) NOT NULL,
  `ifd_number` varchar(250) NOT NULL,
  `ifd_date` varchar(250) NOT NULL,
  `created` varchar(250) NOT NULL,
  `status` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_expenditure_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_expenditure_details` WRITE;
/*!40000 ALTER TABLE `msdp_expenditure_details` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_expenditure_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_financial_year_details`
--

DROP TABLE IF EXISTS `msdp_financial_year_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_financial_year_details` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(250) NOT NULL,
  `created` tinytext NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_financial_year_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_financial_year_details` WRITE;
/*!40000 ALTER TABLE `msdp_financial_year_details` DISABLE KEYS */;
INSERT INTO `msdp_financial_year_details` VALUES (1,'2013-2014','');
/*!40000 ALTER TABLE `msdp_financial_year_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_foundation`
--

DROP TABLE IF EXISTS `msdp_foundation`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_foundation` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `minister` varchar(200) NOT NULL,
  `date` varchar(25) NOT NULL,
  `remarks` varchar(300) NOT NULL,
  `created` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_foundation`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_foundation` WRITE;
/*!40000 ALTER TABLE `msdp_foundation` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_foundation` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_fund_allocation`
--

DROP TABLE IF EXISTS `msdp_fund_allocation`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_fund_allocation` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `rel_type` int(11) NOT NULL,
  `state` int(11) NOT NULL,
  `installment` int(11) NOT NULL,
  `allocated_amount` decimal(15,5) NOT NULL,
  `sna_refund` decimal(15,5) NOT NULL,
  `total_fund_transit` decimal(15,5) DEFAULT NULL,
  `release_date` varchar(25) DEFAULT NULL,
  `refund_date` varchar(25) DEFAULT NULL,
  `sanction_no` varchar(255) DEFAULT NULL,
  `letter_no` varchar(255) DEFAULT NULL,
  `sanction_document` varchar(255) DEFAULT NULL,
  `remarks` varchar(255) NOT NULL,
  `year` varchar(255) NOT NULL,
  `created` varchar(255) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  `status_release` int(11) DEFAULT NULL,
  `status_refund` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=245 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_fund_allocation`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_fund_allocation` WRITE;
/*!40000 ALTER TABLE `msdp_fund_allocation` DISABLE KEYS */;
INSERT INTO `msdp_fund_allocation` VALUES (8,1,28,2,689.91600,0.00000,0.00000,'31-01-2022',NULL,'MsDP-13/88/2017-MsDP-MOMA','','','Ok','2021-22','1700638721','2023-11-22 13:08:41',870,'2023-11-22 17:50:42',870,NULL,1,NULL);
/*!40000 ALTER TABLE `msdp_fund_allocation` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_fund_allocation_old`
--

DROP TABLE IF EXISTS `msdp_fund_allocation_old`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_fund_allocation_old` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state` int(11) NOT NULL,
  `allocated_amount` int(11) NOT NULL,
  `remarks` varchar(255) NOT NULL,
  `year` varchar(255) NOT NULL,
  `created` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_fund_allocation_old`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_fund_allocation_old` WRITE;
/*!40000 ALTER TABLE `msdp_fund_allocation_old` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_fund_allocation_old` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_fund_management2`
--

DROP TABLE IF EXISTS `msdp_fund_management2`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_fund_management2` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `rel_type` int(11) DEFAULT NULL,
  `state` int(11) DEFAULT NULL,
  `legancy_data` tinyint(4) DEFAULT NULL,
  `interest_remitted` tinyint(4) DEFAULT NULL,
  `interest_amount` decimal(15,5) DEFAULT NULL,
  `committed_liability` decimal(15,5) DEFAULT NULL,
  `centre_share_transfer_pending_into_sna` decimal(15,5) DEFAULT NULL,
  `geo_tagging_date` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `geo_tagging_per` bigint(20) DEFAULT NULL,
  `total_assets_geotagged` bigint(20) DEFAULT NULL,
  `current_status_assets_geotagged` bigint(20) DEFAULT NULL,
  `total_cost_dropped_project` decimal(15,5) DEFAULT NULL,
  `total_cetral_share_dropped_project` decimal(15,5) DEFAULT NULL,
  `uc_central_share_receive` decimal(15,5) DEFAULT NULL,
  `provisional_central_expenditure` decimal(15,5) DEFAULT NULL,
  `state_share_transfer_pending_into_sna` decimal(15,5) DEFAULT NULL,
  `remarks_mis` varchar(255) DEFAULT NULL,
  `remarks_cfs` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=66 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_fund_management2`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_fund_management2` WRITE;
/*!40000 ALTER TABLE `msdp_fund_management2` DISABLE KEYS */;
INSERT INTO `msdp_fund_management2` VALUES (1,1,35,1,1,22.11000,743.25000,0.00000,'24-04-2025',100,107,107,NULL,NULL,NULL,0.00000,NULL,'','',1,'2023-11-28 15:50:34',848,'2025-05-19 21:13:11',NULL);
/*!40000 ALTER TABLE `msdp_fund_management2` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_hq`
--

DROP TABLE IF EXISTS `msdp_hq`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_hq` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `hq_name` varchar(255) NOT NULL,
  `state_code` int(11) NOT NULL,
  `disct_code` varchar(10) NOT NULL,
  `created` tinytext NOT NULL,
  `type` int(11) NOT NULL DEFAULT 2,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=101 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_hq`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_hq` WRITE;
/*!40000 ALTER TABLE `msdp_hq` DISABLE KEYS */;
INSERT INTO `msdp_hq` VALUES (1,'West Garo Hills',17,'293','',2);
/*!40000 ALTER TABLE `msdp_hq` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_inauguration`
--

DROP TABLE IF EXISTS `msdp_inauguration`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_inauguration` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `minister` varchar(50) NOT NULL,
  `date` varchar(25) NOT NULL,
  `remarks` varchar(300) NOT NULL,
  `created` varchar(20) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_inauguration`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_inauguration` WRITE;
/*!40000 ALTER TABLE `msdp_inauguration` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_inauguration` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_interest_cfi`
--

DROP TABLE IF EXISTS `msdp_interest_cfi`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_interest_cfi` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `cfi_date` varchar(255) DEFAULT NULL,
  `year` varchar(255) NOT NULL,
  `document_cfi` longtext DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `created_by` bigint(20) NOT NULL,
  `is_delete` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_interest_cfi`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_interest_cfi` WRITE;
/*!40000 ALTER TABLE `msdp_interest_cfi` DISABLE KEYS */;
INSERT INTO `msdp_interest_cfi` VALUES (2,33,206.78,'31-03-2025','2024-25','f45a3b38397316838a14d49996c50bec.pdf','2025-05-12 13:03:18','2025-05-12 13:03:18',32,NULL);
/*!40000 ALTER TABLE `msdp_interest_cfi` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_interest_due_cfi`
--

DROP TABLE IF EXISTS `msdp_interest_due_cfi`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_interest_due_cfi` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `State` varchar(27) NOT NULL,
  `central_share_interest_amount_to_deposited` decimal(6,2) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=29 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_interest_due_cfi`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_interest_due_cfi` WRITE;
/*!40000 ALTER TABLE `msdp_interest_due_cfi` DISABLE KEYS */;
INSERT INTO `msdp_interest_due_cfi` VALUES (1,35,'ANDAMAN AND NICOBAR ISLANDS',0.46);
/*!40000 ALTER TABLE `msdp_interest_due_cfi` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_items`
--

DROP TABLE IF EXISTS `msdp_items`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_items` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `sector_id` int(11) DEFAULT NULL,
  `cost_norms` varchar(255) DEFAULT NULL,
  `items` varchar(255) DEFAULT NULL,
  `share` varchar(255) DEFAULT NULL,
  `item_code` varchar(255) DEFAULT NULL,
  `Status` varchar(255) DEFAULT NULL,
  `type` varchar(5) DEFAULT NULL,
  `project_type` varchar(25) DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=365 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_items`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_items` WRITE;
/*!40000 ALTER TABLE `msdp_items` DISABLE KEYS */;
INSERT INTO `msdp_items` VALUES (2,1,'','School Building (Primary)(Co-ed.)','','101','',NULL,NULL,1);
/*!40000 ALTER TABLE `msdp_items` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_items_1`
--

DROP TABLE IF EXISTS `msdp_items_1`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_items_1` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `sector_id` int(11) DEFAULT NULL,
  `cost_norms` varchar(255) DEFAULT NULL,
  `items` varchar(255) DEFAULT NULL,
  `share` varchar(255) DEFAULT NULL,
  `item_code` varchar(255) DEFAULT NULL,
  `Status` varchar(255) DEFAULT NULL,
  `type` varchar(5) DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=363 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_items_1`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_items_1` WRITE;
/*!40000 ALTER TABLE `msdp_items_1` DISABLE KEYS */;
INSERT INTO `msdp_items_1` VALUES (2,1,'','School Building (Primary)(Co-ed.)','','101','',NULL,1);
/*!40000 ALTER TABLE `msdp_items_1` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_line_ministry`
--

DROP TABLE IF EXISTS `msdp_line_ministry`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_line_ministry` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `comment_id` bigint(20) DEFAULT NULL,
  `remark` text DEFAULT NULL,
  `document_upload` varchar(300) DEFAULT NULL,
  `upload_om` varchar(300) DEFAULT NULL,
  `om_date` varchar(300) DEFAULT NULL,
  `forwarded_to` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `status` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `pmjvk_uc_legacy_id` (`pmjvk_uc_legacy_id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_line_ministry`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_line_ministry` WRITE;
/*!40000 ALTER TABLE `msdp_line_ministry` DISABLE KEYS */;
INSERT INTO `msdp_line_ministry` VALUES (2,23534,7,NULL,NULL,'c2a202daa7c76c85a0a4e776b6b9e6d7.pdf','01-01-2025',905,1,'2025-01-07 14:14:14',NULL,'2025-01-09 10:41:13',NULL,0,0);
/*!40000 ALTER TABLE `msdp_line_ministry` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_line_ministry_comment`
--

DROP TABLE IF EXISTS `msdp_line_ministry_comment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_line_ministry_comment` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `line_ministry_doc` varchar(500) DEFAULT NULL,
  `approval` varchar(100) DEFAULT NULL,
  `remarks` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `pmjvk_uc_legacy_id` (`pmjvk_uc_legacy_id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_line_ministry_comment`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_line_ministry_comment` WRITE;
/*!40000 ALTER TABLE `msdp_line_ministry_comment` DISABLE KEYS */;
INSERT INTO `msdp_line_ministry_comment` VALUES (2,23534,'fae9a425fe1c5033c1a65686aa45487e.pdf',NULL,'hh',905,'2025-01-07 16:41:04',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `msdp_line_ministry_comment` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_local_body_type`
--

DROP TABLE IF EXISTS `msdp_local_body_type`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_local_body_type` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `local_body_code` int(11) DEFAULT NULL,
  `local_body_type_name` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0 COMMENT '1=> Yes, 0=>No',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=21 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_local_body_type`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_local_body_type` WRITE;
/*!40000 ALTER TABLE `msdp_local_body_type` DISABLE KEYS */;
INSERT INTO `msdp_local_body_type` VALUES (1,4,'Municipal Corporations',1,'2022-06-29 09:57:25',0);
/*!40000 ALTER TABLE `msdp_local_body_type` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_mother_sanction`
--

DROP TABLE IF EXISTS `msdp_mother_sanction`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_mother_sanction` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `rel_type` int(11) DEFAULT NULL,
  `state` int(11) DEFAULT NULL,
  `installment` int(11) DEFAULT NULL,
  `allocated_amount` decimal(15,5) DEFAULT NULL,
  `release_date` varchar(25) DEFAULT NULL,
  `sanction_no` varchar(255) DEFAULT NULL,
  `sanction_document` varchar(255) DEFAULT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `year` varchar(255) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  `status_release` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=35 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_mother_sanction`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_mother_sanction` WRITE;
/*!40000 ALTER TABLE `msdp_mother_sanction` DISABLE KEYS */;
INSERT INTO `msdp_mother_sanction` VALUES (2,1,2,NULL,5000.00000,'10-09-2025','Computer No. 148005 No.21/19/2025-MsDP-MoMA',NULL,NULL,'2025-26',NULL,1,NULL,NULL,0,1);
/*!40000 ALTER TABLE `msdp_mother_sanction` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_municipal_corporations`
--

DROP TABLE IF EXISTS `msdp_municipal_corporations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_municipal_corporations` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `district_code` int(11) DEFAULT NULL,
  `msdp_local_body_type_id` int(11) DEFAULT NULL,
  `local_body_code` int(11) DEFAULT NULL,
  `local_body_name` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0 COMMENT '1=> Yes, 0=>No',
  PRIMARY KEY (`id`),
  KEY `msdp_municipal_corporations_msdp_local_body_type_fk` (`msdp_local_body_type_id`),
  KEY `msdp_municipal_corporations_msdp_district_fk` (`msdp_district_id`),
  KEY `msdp_municipal_corporations_msdp_state_fk` (`msdp_state_id`),
  KEY `msdp_municipal_corporations_msdp_users_fk` (`created_by`),
  CONSTRAINT `msdp_municipal_corporations_msdp_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `msdp_municipal_corporations_msdp_local_body_type_fk` FOREIGN KEY (`msdp_local_body_type_id`) REFERENCES `msdp_local_body_type` (`id`),
  CONSTRAINT `msdp_municipal_corporations_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`),
  CONSTRAINT `msdp_municipal_corporations_msdp_users_fk` FOREIGN KEY (`created_by`) REFERENCES `msdp_users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2006 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_municipal_corporations`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_municipal_corporations` WRITE;
/*!40000 ALTER TABLE `msdp_municipal_corporations` DISABLE KEYS */;
INSERT INTO `msdp_municipal_corporations` VALUES (1,26,320,21,354,1,250543,'Berhampur',1,'2022-06-29 11:15:17',0);
/*!40000 ALTER TABLE `msdp_municipal_corporations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_organization`
--

DROP TABLE IF EXISTS `msdp_organization`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_organization` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `created` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_organization`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_organization` WRITE;
/*!40000 ALTER TABLE `msdp_organization` DISABLE KEYS */;
INSERT INTO `msdp_organization` VALUES (1,'Central University','');
/*!40000 ALTER TABLE `msdp_organization` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_photos`
--

DROP TABLE IF EXISTS `msdp_photos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_photos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `caption` varchar(150) DEFAULT NULL,
  `image` varchar(250) DEFAULT NULL,
  `status` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_photos`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_photos` WRITE;
/*!40000 ALTER TABLE `msdp_photos` DISABLE KEYS */;
INSERT INTO `msdp_photos` VALUES (1,'Image 1','footer-gallery-3.png',NULL);
/*!40000 ALTER TABLE `msdp_photos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_physical_progress`
--

DROP TABLE IF EXISTS `msdp_physical_progress`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_physical_progress` (
  `msdp_state_id` int(11) DEFAULT NULL,
  `state_ut_cgo` varchar(54) DEFAULT NULL,
  `unit_comp` varchar(6) DEFAULT NULL,
  `unit_dropped` varchar(6) DEFAULT NULL,
  `unit_work_prog` varchar(5) DEFAULT NULL,
  `unit_not_started` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_physical_progress`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_physical_progress` WRITE;
/*!40000 ALTER TABLE `msdp_physical_progress` DISABLE KEYS */;
INSERT INTO `msdp_physical_progress` VALUES (864,'Aligarh Muslim University','','0','2',2);
/*!40000 ALTER TABLE `msdp_physical_progress` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_physicalreport`
--

DROP TABLE IF EXISTS `msdp_physicalreport`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_physicalreport` (
  `ID` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `projects_id` varchar(150) NOT NULL DEFAULT '',
  `projects_unit_id` varchar(300) DEFAULT '',
  `address_udise_code` varchar(300) DEFAULT NULL,
  `address` varchar(300) DEFAULT NULL,
  `status_of_work` varchar(300) DEFAULT NULL COMMENT '1=>Completed,2=>In Progress,3=>Not Started',
  `status_of_work_completed_percent` varchar(300) DEFAULT NULL,
  `status_of_work_completed_up_to` varchar(300) DEFAULT NULL,
  `expected_date_of_completion` varchar(300) DEFAULT NULL,
  `reason_for_delay_work` varchar(500) DEFAULT NULL,
  `unit_funtional` int(11) DEFAULT NULL,
  `name_of_executing_department` varchar(200) DEFAULT NULL,
  `exp_till_quarter` varchar(200) DEFAULT NULL,
  `state_released` varchar(200) DEFAULT NULL,
  `state_exp` varchar(200) DEFAULT NULL,
  `upload_physicalreport` varchar(300) DEFAULT NULL,
  `no_units` varchar(300) DEFAULT NULL,
  `completed` varchar(300) DEFAULT NULL,
  `is_completed` int(11) DEFAULT 0,
  `work_progress` varchar(300) DEFAULT NULL,
  `is_work_progress` int(11) DEFAULT 0,
  `not_start` varchar(300) DEFAULT NULL,
  `is_not_start` int(11) DEFAULT 0,
  `is_tobedropped` int(11) DEFAULT NULL,
  `to_be_dropped` int(11) DEFAULT 0,
  `completed_functional` varchar(300) DEFAULT NULL,
  `is_completed_functional` int(11) DEFAULT NULL,
  `actual_status` varchar(200) DEFAULT NULL,
  `Quaterly` varchar(200) DEFAULT NULL,
  `financial_year` varchar(200) DEFAULT NULL,
  `created` varchar(200) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`ID`),
  KEY `msdp_physicalreport_exp_till_quarter_idx` (`exp_till_quarter`),
  KEY `msdp_physicalreport_projects_id_idx` (`projects_id`),
  KEY `msdp_physicalreport_projects_unit_id_idx` (`projects_unit_id`)
) ENGINE=InnoDB AUTO_INCREMENT=27203 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_physicalreport`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_physicalreport` WRITE;
/*!40000 ALTER TABLE `msdp_physicalreport` DISABLE KEYS */;
INSERT INTO `msdp_physicalreport` VALUES (1,'MZOT20190073','MZOT20190073/1',NULL,NULL,'1','100','3','2024-01-27',NULL,NULL,'Mizoram State Sports Council',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'Q3','2024-25',NULL,'2025-02-17 05:32:42',NULL);
/*!40000 ALTER TABLE `msdp_physicalreport` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_project_location`
--

DROP TABLE IF EXISTS `msdp_project_location`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_project_location` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(20) NOT NULL,
  `locality_unit` varchar(200) DEFAULT NULL,
  `complete_address` varchar(200) DEFAULT NULL,
  `uni_area` varchar(200) DEFAULT NULL,
  `uni_cost` varchar(100) DEFAULT NULL,
  `pr_lat` varchar(50) DEFAULT NULL,
  `pr_lng` varchar(50) DEFAULT NULL,
  `pr_image` varchar(100) DEFAULT NULL,
  `pr_image_1` varchar(100) DEFAULT NULL,
  `pr_image_2` varchar(100) DEFAULT NULL,
  `work_compt` varchar(100) DEFAULT NULL,
  `created_on` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=75 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_project_location`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_project_location` WRITE;
/*!40000 ALTER TABLE `msdp_project_location` DISABLE KEYS */;
INSERT INTO `msdp_project_location` VALUES (1,'164','dasfs',NULL,'dasfdasf','100000','1456456.1','345646.2',NULL,NULL,NULL,NULL,'2019-04-16 06:43:05',0);
/*!40000 ALTER TABLE `msdp_project_location` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_project_photos`
--

DROP TABLE IF EXISTS `msdp_project_photos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_project_photos` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `projects_id` int(11) NOT NULL,
  `images` varchar(500) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_project_photos`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_project_photos` WRITE;
/*!40000 ALTER TABLE `msdp_project_photos` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_project_photos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_projects`
--

DROP TABLE IF EXISTS `msdp_projects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_projects` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) NOT NULL,
  `name_of_project` text DEFAULT NULL,
  `is_gap_filling` int(11) DEFAULT NULL,
  `gap_filling` varchar(150) DEFAULT NULL,
  `gap_fill` varchar(150) DEFAULT NULL,
  `no_of_units` varchar(20) DEFAULT NULL,
  `unit_cost` varchar(20) DEFAULT NULL,
  `sharing_ratio` varchar(10) DEFAULT NULL,
  `central_share` int(11) DEFAULT NULL,
  `state_share` int(11) DEFAULT NULL,
  `state_share_amt` varchar(100) DEFAULT NULL,
  `central_share_amt` varchar(100) DEFAULT NULL,
  `agency_name` text DEFAULT NULL,
  `projects_duration` text DEFAULT NULL,
  `dis_status` int(11) DEFAULT -1,
  `project_doc` text DEFAULT NULL,
  `appendix_doc` text DEFAULT NULL,
  `project_docxs` text DEFAULT NULL,
  `created` varchar(20) DEFAULT NULL,
  `state` int(11) DEFAULT NULL,
  `district` int(11) DEFAULT NULL,
  `town` int(11) DEFAULT NULL,
  `sector` int(11) DEFAULT NULL,
  `project_type` int(11) DEFAULT NULL,
  `ministry_status` int(11) DEFAULT -1,
  `state_slssc` int(11) DEFAULT -1,
  `state_status` int(11) DEFAULT -1,
  `state_drop_status` int(11) DEFAULT -1,
  `ministry_drop_status` int(11) DEFAULT -1,
  `ministry_slssc` int(11) DEFAULT -1,
  `ministry_drop_remarks` varchar(250) DEFAULT NULL,
  `ministry_upload_attachment` tinytext DEFAULT NULL,
  `uc_doc` text DEFAULT NULL,
  `district_upload_attachment` text DEFAULT NULL,
  `state_upload_attachment` text DEFAULT NULL,
  `district_drop_status` int(11) DEFAULT -1,
  `district_remarks` varchar(250) DEFAULT NULL,
  `state_remarks` varchar(250) DEFAULT NULL,
  `is_innovative` int(11) DEFAULT NULL,
  `other` text DEFAULT NULL,
  `ec_num` text DEFAULT NULL,
  `ap_date` varchar(25) DEFAULT NULL,
  `dueDateSave` date DEFAULT NULL,
  `images` text DEFAULT NULL,
  `project_cost_lakh_tb` text DEFAULT NULL,
  `catchment_area_minority_population_percentage_tb` text DEFAULT NULL,
  `similar_project` text DEFAULT NULL,
  `is_similar_project` text DEFAULT NULL,
  `total_area` text DEFAULT NULL,
  `is_improvement` text DEFAULT NULL,
  `is_construction` text DEFAULT NULL,
  `project_requirements` text DEFAULT NULL,
  `is_requirements` text DEFAULT NULL,
  `project_justination` text DEFAULT NULL,
  `water_location` text DEFAULT NULL,
  `is_water_location` text DEFAULT NULL,
  `electricity_location` text DEFAULT NULL,
  `is_location` text DEFAULT NULL,
  `connectivity` text DEFAULT NULL,
  `approval_slc` text DEFAULT NULL,
  `is_approval` text DEFAULT NULL,
  `is_alternative` text DEFAULT NULL,
  `alternative_projectid` text DEFAULT NULL,
  `total_cost` text DEFAULT NULL,
  `skill_development` text DEFAULT NULL,
  `whether_avail` text DEFAULT NULL,
  `cost_norms` text DEFAULT NULL,
  `scheme_of_line_ministry` text DEFAULT NULL,
  `name_of_the_line_ministry_ddm` text DEFAULT NULL,
  `gps_cordinate` text DEFAULT NULL,
  `total_minority_population` text DEFAULT NULL,
  `geo_tagging_coordinates` text DEFAULT NULL,
  `innovative` text DEFAULT NULL,
  `address_tb` text DEFAULT NULL,
  `name_project_tb` text DEFAULT NULL,
  `block` text DEFAULT NULL,
  `revised_date` text DEFAULT NULL,
  `shedule_date` text DEFAULT NULL,
  `cost_landtb` text DEFAULT NULL,
  `cost_buildingtb` text DEFAULT NULL,
  `cost_compundtb` text DEFAULT NULL,
  `dpr_uploaded` text DEFAULT NULL,
  `is_constgreen` int(11) DEFAULT NULL,
  `no_unittb` text DEFAULT NULL,
  `total_built` text DEFAULT NULL,
  `total_plinth` text DEFAULT NULL,
  `is_similar_project_earlier` int(11) DEFAULT NULL,
  `similar_project_earlier` text DEFAULT NULL,
  `latest_par` text DEFAULT NULL,
  `units_cost_lakh` text DEFAULT NULL,
  `is_latest_par` int(11) DEFAULT NULL,
  `cost_civil` text DEFAULT NULL,
  `cost_sanitary` text DEFAULT NULL,
  `cost_eliectrification` text DEFAULT NULL,
  `cost_landscape` text DEFAULT NULL,
  `other_cost` text DEFAULT NULL,
  `is_water_connection` int(11) DEFAULT NULL,
  `est_contract` text DEFAULT NULL,
  `is_electricity_conn` int(11) DEFAULT NULL,
  `is_plan_premise` int(11) DEFAULT NULL,
  `carpetarea_uploaded` text DEFAULT NULL,
  `approach_road` text DEFAULT NULL,
  `siteplan_uploaded` text DEFAULT NULL,
  `floorplan_uploaded` text DEFAULT NULL,
  `is_approach_road` int(11) DEFAULT NULL,
  `totalbuilt_uploaded` text DEFAULT NULL,
  `is_upload_appendix` int(11) DEFAULT NULL,
  `Minority_poplution` text DEFAULT NULL,
  `upload_appendix` text DEFAULT NULL,
  `is_normsdesign` int(11) DEFAULT NULL,
  `is_slcslccaprv` int(11) DEFAULT NULL,
  `is_availabiltyland` int(11) DEFAULT NULL,
  `no_dulication` text DEFAULT NULL,
  `is_maintenances_cost` int(11) DEFAULT NULL,
  `is_recurring_cost` int(11) DEFAULT NULL,
  `is_no_dulication` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_projects`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_projects` WRITE;
/*!40000 ALTER TABLE `msdp_projects` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_projects` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_projectsdetails`
--

DROP TABLE IF EXISTS `msdp_projectsdetails`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_projectsdetails` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name_of_project` varchar(225) DEFAULT NULL,
  `no_of_units` varchar(20) DEFAULT NULL,
  `unit_cost` varchar(20) DEFAULT NULL,
  `sharing_ratio` varchar(10) DEFAULT NULL,
  `central_share` int(11) DEFAULT NULL,
  `state_share` int(11) DEFAULT NULL,
  `dis_status` int(11) DEFAULT NULL,
  `created` varchar(20) DEFAULT NULL,
  `state` int(11) DEFAULT NULL,
  `district` int(11) DEFAULT NULL,
  `sector` int(11) DEFAULT NULL,
  `project_type` int(11) DEFAULT NULL,
  `state_status` int(11) DEFAULT NULL,
  `state_slssc` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_projectsdetails`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_projectsdetails` WRITE;
/*!40000 ALTER TABLE `msdp_projectsdetails` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_projectsdetails` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_qpr_upload`
--

DROP TABLE IF EXISTS `msdp_qpr_upload`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_qpr_upload` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state` int(11) NOT NULL,
  `district` int(11) NOT NULL,
  `financial_year` varchar(200) NOT NULL,
  `block` int(11) NOT NULL,
  `quaterly` int(11) NOT NULL,
  `projrct_id` int(11) NOT NULL,
  `no_of_unit` int(11) NOT NULL,
  `unit_cost` int(11) NOT NULL,
  `sharing_ratio` int(11) NOT NULL,
  `ministry_central_share` int(11) NOT NULL,
  `ec_num` int(11) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `amount` int(11) NOT NULL,
  `release_date` varchar(255) NOT NULL,
  `state_amount` int(11) NOT NULL,
  `utilisation` int(11) NOT NULL,
  `state_release_date` varchar(255) NOT NULL,
  `no_of_unit_completed` int(11) NOT NULL,
  `state_utilisation` int(11) NOT NULL,
  `state_installment_amount` int(11) NOT NULL,
  `ministry_state_share` int(11) NOT NULL,
  `state_installment_no` int(11) NOT NULL,
  `no_of_unit_not_start` int(11) NOT NULL,
  `completion_date` varchar(255) NOT NULL,
  `no_of_unit_progress` int(11) NOT NULL,
  `status_of_work` varchar(28) NOT NULL,
  `agency_name` varchar(255) NOT NULL,
  `unit_commissioned` int(11) NOT NULL,
  `state_status` int(11) NOT NULL DEFAULT -1,
  `percentage_uc_center` varchar(100) NOT NULL,
  `percentage_uc_state` varchar(100) NOT NULL,
  `created` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_qpr_upload`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_qpr_upload` WRITE;
/*!40000 ALTER TABLE `msdp_qpr_upload` DISABLE KEYS */;
INSERT INTO `msdp_qpr_upload` VALUES (3,5,60,'2018-2019',336,6,95,4,5,60,3000000,222,1,1500000,'09/10/2018',4500,34543,'10/03/2018',1,3443,0,2000000,1,1,'22-10-2018',1,'50','dsfdsf',1,1,'60','40','1540189880');
/*!40000 ALTER TABLE `msdp_qpr_upload` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_qpreport`
--

DROP TABLE IF EXISTS `msdp_qpreport`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_qpreport` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `status` varchar(250) DEFAULT NULL,
  `upload_date` varchar(50) DEFAULT NULL,
  `quaterly` varchar(300) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created` varchar(25) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `msdp_QPReport_pmjvk_uc_legacy_id_idx` (`pmjvk_uc_legacy_id`)
) ENGINE=InnoDB AUTO_INCREMENT=33521 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_qpreport`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_qpreport` WRITE;
/*!40000 ALTER TABLE `msdp_qpreport` DISABLE KEYS */;
INSERT INTO `msdp_qpreport` VALUES (1,23518,'1','2024-25','Q3',24,'2025-02-18 11:15:14');
/*!40000 ALTER TABLE `msdp_qpreport` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_release_fund`
--

DROP TABLE IF EXISTS `msdp_release_fund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_release_fund` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `proj_id` int(11) NOT NULL,
  `state` int(11) NOT NULL,
  `district` int(11) NOT NULL,
  `amount` varchar(225) NOT NULL,
  `release_date` varchar(25) NOT NULL,
  `created` varchar(25) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `sanction_document` varchar(300) DEFAULT NULL,
  `sanction_number` varchar(300) DEFAULT NULL,
  `ifd_number` varchar(300) DEFAULT NULL,
  `ifd_details` varchar(300) DEFAULT NULL,
  `budget_class` varchar(300) DEFAULT NULL,
  `minor_budget_class` varchar(300) DEFAULT NULL,
  `remarks` varchar(300) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=31 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_release_fund`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_release_fund` WRITE;
/*!40000 ALTER TABLE `msdp_release_fund` DISABLE KEYS */;
INSERT INTO `msdp_release_fund` VALUES (1,95,5,60,'1500000','09/10/2018','1536559056',1,'1536559056sanction_doc pdf.pdf',NULL,NULL,NULL,NULL,NULL,'ministry first installment');
/*!40000 ALTER TABLE `msdp_release_fund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_sanction_upload_master`
--

DROP TABLE IF EXISTS `msdp_sanction_upload_master`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_sanction_upload_master` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `release_date` date DEFAULT NULL,
  `sanction_document` varchar(150) DEFAULT NULL,
  `sanction_number` varchar(100) DEFAULT NULL,
  `ifd_number` varchar(100) DEFAULT NULL,
  `ifd_details` varchar(300) DEFAULT NULL,
  `sanction_amount` varchar(100) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `created_by` int(11) DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=733 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_sanction_upload_master`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_sanction_upload_master` WRITE;
/*!40000 ALTER TABLE `msdp_sanction_upload_master` DISABLE KEYS */;
INSERT INTO `msdp_sanction_upload_master` VALUES (1,12,'1969-12-30','522db2c95e2a6271b84bd63ecba1a067.pdf','3242342','234234','dfsgsdfg','324234','2022-06-01 14:29:23',678,0);
/*!40000 ALTER TABLE `msdp_sanction_upload_master` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_sector`
--

DROP TABLE IF EXISTS `msdp_sector`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_sector` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `sector_name` varchar(255) DEFAULT NULL,
  `sector_code` varchar(255) DEFAULT NULL,
  `Status` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=29 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_sector`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_sector` WRITE;
/*!40000 ALTER TABLE `msdp_sector` DISABLE KEYS */;
INSERT INTO `msdp_sector` VALUES (1,'Education','ED','',0);
/*!40000 ALTER TABLE `msdp_sector` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_skill`
--

DROP TABLE IF EXISTS `msdp_skill`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_skill` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `skill_name` varchar(255) NOT NULL,
  `status` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_skill`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_skill` WRITE;
/*!40000 ALTER TABLE `msdp_skill` DISABLE KEYS */;
INSERT INTO `msdp_skill` VALUES (1,'ITI','');
/*!40000 ALTER TABLE `msdp_skill` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_slc_meeting`
--

DROP TABLE IF EXISTS `msdp_slc_meeting`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_slc_meeting` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) NOT NULL,
  `quarter_type` varchar(255) DEFAULT NULL,
  `financial_year` varchar(255) DEFAULT NULL,
  `quarter_date` varchar(255) DEFAULT NULL,
  `quarter_document` varchar(255) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `is_delete` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_slc_meeting`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_slc_meeting` WRITE;
/*!40000 ALTER TABLE `msdp_slc_meeting` DISABLE KEYS */;
INSERT INTO `msdp_slc_meeting` VALUES (1,35,'Q1','2025-05-13','2025-05-13','61febd45e4b2a49fed65660ca3ab0305.pdf','2025-05-13 11:29:28','2025-05-13 11:29:28',2,NULL);
/*!40000 ALTER TABLE `msdp_slc_meeting` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_sna_balance`
--

DROP TABLE IF EXISTS `msdp_sna_balance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_sna_balance` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state` int(11) NOT NULL,
  `sna_balance` decimal(15,5) NOT NULL,
  `updated_date` varchar(100) NOT NULL,
  `year` varchar(255) NOT NULL,
  `upload_sna_report` varchar(500) NOT NULL,
  `created_by` bigint(20) NOT NULL,
  `created_at` datetime NOT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=81 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_sna_balance`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_sna_balance` WRITE;
/*!40000 ALTER TABLE `msdp_sna_balance` DISABLE KEYS */;
INSERT INTO `msdp_sna_balance` VALUES (43,35,69.31000,'24-04-2025','2025-2026','9d9d4f768e3466bea84c855bc29d5891.pdf',1,'2023-10-30 16:32:18',848,'2025-04-25 11:58:25',NULL);
/*!40000 ALTER TABLE `msdp_sna_balance` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_sna_balance_monthly`
--

DROP TABLE IF EXISTS `msdp_sna_balance_monthly`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_sna_balance_monthly` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_code` int(11) NOT NULL,
  `sna_balance` decimal(15,2) NOT NULL,
  `sna_date` date NOT NULL,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_by` int(11) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=559 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_sna_balance_monthly`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_sna_balance_monthly` WRITE;
/*!40000 ALTER TABLE `msdp_sna_balance_monthly` DISABLE KEYS */;
INSERT INTO `msdp_sna_balance_monthly` VALUES (1,35,2.28,'2024-04-01',1,'2025-08-13 04:49:22',0,'0000-00-00 00:00:00',0);
/*!40000 ALTER TABLE `msdp_sna_balance_monthly` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_sna_fund`
--

DROP TABLE IF EXISTS `msdp_sna_fund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_sna_fund` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) NOT NULL,
  `center_share_amount` decimal(15,2) NOT NULL,
  `center_share_date` varchar(255) DEFAULT NULL,
  `state_share_amount` decimal(15,2) NOT NULL,
  `state_share_date` varchar(255) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `created_by` bigint(20) NOT NULL,
  `is_delete` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_sna_fund`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_sna_fund` WRITE;
/*!40000 ALTER TABLE `msdp_sna_fund` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_sna_fund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_state`
--

DROP TABLE IF EXISTS `msdp_state`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_state` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_code` int(11) DEFAULT NULL,
  `short_name` varchar(2) DEFAULT NULL,
  `state_name` varchar(27) NOT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 1 COMMENT '1=> Active, 0=>Inactive',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=39 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_state`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_state` WRITE;
/*!40000 ALTER TABLE `msdp_state` DISABLE KEYS */;
INSERT INTO `msdp_state` VALUES (1,35,'AN','Andaman & Nicobar',1,'2022-06-27 09:52:27',1);
/*!40000 ALTER TABLE `msdp_state` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_state_approval_year`
--

DROP TABLE IF EXISTS `msdp_state_approval_year`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_state_approval_year` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `rel_type` int(11) DEFAULT NULL,
  `state` int(11) DEFAULT NULL,
  `year_approval` varchar(255) DEFAULT NULL,
  `state_release` decimal(10,5) DEFAULT NULL,
  `due_state_share` decimal(10,5) DEFAULT NULL,
  `state_expenditure` decimal(10,5) DEFAULT NULL,
  `uc_central_share_receive` decimal(10,5) DEFAULT NULL,
  `provisional_central_expenditure` decimal(10,5) DEFAULT NULL,
  `reported_central` decimal(10,5) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=298 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_state_approval_year`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_state_approval_year` WRITE;
/*!40000 ALTER TABLE `msdp_state_approval_year` DISABLE KEYS */;
INSERT INTO `msdp_state_approval_year` VALUES (5,1,28,'2019-20',5815.26000,5056.85000,0.00000,0.00000,0.00000,0.00000,867,'2023-10-18 14:48:49',870,'2023-12-20 14:40:43',NULL);
/*!40000 ALTER TABLE `msdp_state_approval_year` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_state_fund`
--

DROP TABLE IF EXISTS `msdp_state_fund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_state_fund` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) NOT NULL,
  `year` varchar(255) NOT NULL,
  `allocated_amount` decimal(15,2) NOT NULL,
  `release_date` varchar(255) DEFAULT NULL,
  `total_fund_transit` decimal(15,2) DEFAULT NULL,
  `sanction_no` varchar(255) DEFAULT NULL,
  `remark` varchar(255) DEFAULT NULL,
  `document` longtext DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `is_delete` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_state_fund`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_state_fund` WRITE;
/*!40000 ALTER TABLE `msdp_state_fund` DISABLE KEYS */;
INSERT INTO `msdp_state_fund` VALUES (1,11,'2010-11',11.00,'16-03-2011',NULL,'1','11',NULL,'2025-09-07 12:31:07','2025-09-07 12:31:07',31,NULL);
/*!40000 ALTER TABLE `msdp_state_fund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_state_performance`
--

DROP TABLE IF EXISTS `msdp_state_performance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_state_performance` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `state` varchar(54) NOT NULL,
  `legacy_data_status` varchar(12) NOT NULL,
  `uc_percent` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=40 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_state_performance`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_state_performance` WRITE;
/*!40000 ALTER TABLE `msdp_state_performance` DISABLE KEYS */;
INSERT INTO `msdp_state_performance` VALUES (1,12,'Arunachal Pradesh','Approved',77);
/*!40000 ALTER TABLE `msdp_state_performance` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_state_releasefund`
--

DROP TABLE IF EXISTS `msdp_state_releasefund`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_state_releasefund` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `projectid` int(11) NOT NULL,
  `state` int(11) NOT NULL,
  `district` int(11) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `installment_cost` varchar(200) NOT NULL,
  `release_date` varchar(200) NOT NULL,
  `remarks` varchar(200) NOT NULL,
  `state_release_attachment` varchar(200) NOT NULL,
  `created` varchar(25) NOT NULL,
  `total_amount` varchar(25) NOT NULL,
  `amount` varchar(25) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=45 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_state_releasefund`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_state_releasefund` WRITE;
/*!40000 ALTER TABLE `msdp_state_releasefund` DISABLE KEYS */;
INSERT INTO `msdp_state_releasefund` VALUES (2,16,9,135,1,'12000','08/23/2018','FFFFFF','1535010844state_release_attachment dummy_(1).pdf','','','150000');
/*!40000 ALTER TABLE `msdp_state_releasefund` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_subdistrict`
--

DROP TABLE IF EXISTS `msdp_subdistrict`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_subdistrict` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `district_code` int(11) DEFAULT NULL,
  `subdistrict_code` int(11) DEFAULT NULL,
  `subdistrict_name` varchar(200) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0 COMMENT '1=> Yes, 0=>No',
  PRIMARY KEY (`id`),
  KEY `msdp_subdistrict_msdp_users_fk` (`created_by`),
  KEY `msdp_subdistrict_msdp_state_fk` (`msdp_state_id`),
  KEY `msdp_subdistrict_msdp_district_fk` (`msdp_district_id`),
  CONSTRAINT `msdp_subdistrict_msdp_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `msdp_subdistrict_msdp_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`),
  CONSTRAINT `msdp_subdistrict_msdp_users_fk` FOREIGN KEY (`created_by`) REFERENCES `msdp_users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6944 DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_subdistrict`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_subdistrict` WRITE;
/*!40000 ALTER TABLE `msdp_subdistrict` DISABLE KEYS */;
INSERT INTO `msdp_subdistrict` VALUES (1,15,695,1,1,53,'Pahalgam',1,'2022-06-29 06:20:04',0);
/*!40000 ALTER TABLE `msdp_subdistrict` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_submited_uc_certificate`
--

DROP TABLE IF EXISTS `msdp_submited_uc_certificate`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_submited_uc_certificate` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `uc_certificate_id` int(11) NOT NULL,
  `new_uc_received` varchar(100) NOT NULL,
  `uc_document` text NOT NULL,
  `created_by` bigint(20) NOT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0,
  `status` tinyint(4) NOT NULL DEFAULT -1 COMMENT '-1=>Draft, 1=>Pending,2=>Submitted,3=>Accepted',
  `remarks` text DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_submited_uc_certificate`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_submited_uc_certificate` WRITE;
/*!40000 ALTER TABLE `msdp_submited_uc_certificate` DISABLE KEYS */;
INSERT INTO `msdp_submited_uc_certificate` VALUES (2,536,'40','7ed223423156b308416ff0672755ddc8.pdf',16,'2025-03-19 10:22:41',848,'2025-03-20 10:18:01',NULL,0,3,NULL);
/*!40000 ALTER TABLE `msdp_submited_uc_certificate` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_submited_uc_certificate_post_sna`
--

DROP TABLE IF EXISTS `msdp_submited_uc_certificate_post_sna`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;

--
-- Table structure for table `msdp_tokens`
--

DROP TABLE IF EXISTS `msdp_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_tokens` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `token` varchar(100) NOT NULL,
  `user_id` int(11) NOT NULL,
  `created` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=57 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_tokens`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_tokens` WRITE;
/*!40000 ALTER TABLE `msdp_tokens` DISABLE KEYS */;
INSERT INTO `msdp_tokens` VALUES (1,'7632c074f47869396f4e5c2fdf0b5e',1,2017);
/*!40000 ALTER TABLE `msdp_tokens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_top_ticket_project`
--

DROP TABLE IF EXISTS `msdp_top_ticket_project`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_top_ticket_project` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) DEFAULT NULL,
  `unit_id` varchar(150) DEFAULT NULL,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `unit_detail` varchar(300) DEFAULT NULL,
  `unit_status` varchar(300) DEFAULT NULL,
  `benificiary_detail` text DEFAULT NULL,
  `unit_video` varchar(500) DEFAULT NULL,
  `file_path_video` varchar(500) DEFAULT NULL,
  `unit_photo` varchar(500) DEFAULT NULL,
  `file_path` varchar(500) DEFAULT NULL,
  `unit_photo2` varchar(500) DEFAULT NULL,
  `file_path2` varchar(500) DEFAULT NULL,
  `delay_reason_input` varchar(300) DEFAULT NULL,
  `want_to_drop_project` tinyint(4) DEFAULT NULL,
  `reason_for_drop` varchar(300) DEFAULT NULL,
  `expected_date_completion` varchar(300) DEFAULT NULL,
  `project_functional` varchar(300) DEFAULT NULL,
  `reason_non_functional` varchar(300) DEFAULT NULL,
  `excepted_date_functional` varchar(300) DEFAULT NULL,
  `direct_Beneficiaries` varchar(300) DEFAULT NULL,
  `minority_population_impacted_male` varchar(300) DEFAULT NULL,
  `minority_population_impacted_female` varchar(300) DEFAULT NULL,
  `sc_st_population_impact_male` varchar(300) DEFAULT NULL,
  `sc_st_population_impact_female` varchar(300) DEFAULT NULL,
  `indirect_beneficiaries_male` varchar(300) DEFAULT NULL,
  `indirect_beneficiaries_female` varchar(300) DEFAULT NULL,
  `employment_generated_male` varchar(300) DEFAULT NULL,
  `employment_generated_female` varchar(300) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `status` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=53 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_top_ticket_project`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_top_ticket_project` WRITE;
/*!40000 ALTER TABLE `msdp_top_ticket_project` DISABLE KEYS */;
INSERT INTO `msdp_top_ticket_project` VALUES (5,NULL,'KA543ED202321412/1',613585,21412,NULL,'1','This project benefits 240 minority  students have benefitted with free education, free uniforms, Shoes, Books, \r\nFood, Residential facilities and  other daily essential items during their study period. ','',NULL,'',NULL,'',NULL,'Tender in process completed as per State KTPP Act,  Hence delayed.',2,NULL,'31/12/2024',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,18,'2024-10-15 16:44:18',18,'2024-10-16 15:20:19',NULL,0,0);
/*!40000 ALTER TABLE `msdp_top_ticket_project` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_town`
--

DROP TABLE IF EXISTS `msdp_town`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_town` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_id` int(11) NOT NULL,
  `district_id` int(11) NOT NULL,
  `block_id` int(11) DEFAULT NULL,
  `town_name` varchar(255) DEFAULT NULL,
  `town_code` int(11) DEFAULT NULL,
  `total_minority_population` int(11) DEFAULT NULL,
  `total_miniority_percantage` varchar(255) DEFAULT NULL,
  `muslims_population` int(11) DEFAULT NULL,
  `christians_population` int(11) DEFAULT NULL,
  `sikhs_population` int(11) DEFAULT NULL,
  `buddhists_population` int(11) DEFAULT NULL,
  `jains_population` int(11) DEFAULT NULL,
  `type` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=322 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_town`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_town` WRITE;
/*!40000 ALTER TABLE `msdp_town` DISABLE KEYS */;
INSERT INTO `msdp_town` VALUES (1,9,135,1,'Bhojpur Dharampur (NP)',1,28558,'91.23',NULL,NULL,NULL,NULL,NULL,3);
/*!40000 ALTER TABLE `msdp_town` ENABLE KEYS */;
UNLOCK TABLES;


--
-- Table structure for table `msdp_uclist`
--

DROP TABLE IF EXISTS `msdp_uclist`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_uclist` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `projrct_id` int(11) NOT NULL,
  `upload_uc` varchar(300) NOT NULL,
  `total_amount` varchar(300) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `uc_amount` varchar(300) NOT NULL,
  `remark` varchar(300) NOT NULL,
  `created` varchar(25) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_uclist`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_uclist` WRITE;
/*!40000 ALTER TABLE `msdp_uclist` DISABLE KEYS */;
INSERT INTO `msdp_uclist` VALUES (1,0,'','',0,'','','1555993977');
/*!40000 ALTER TABLE `msdp_uclist` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_upload_images`
--

DROP TABLE IF EXISTS `msdp_upload_images`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_upload_images` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` int(11) NOT NULL,
  `up_images` varchar(300) DEFAULT NULL,
  `up_imagesa` varchar(300) DEFAULT NULL,
  `up_imagesb` varchar(300) DEFAULT NULL,
  `up_imagesc` varchar(300) DEFAULT NULL,
  `up_imagesd` varchar(300) DEFAULT NULL,
  `up_image1` varchar(100) DEFAULT NULL,
  `up_image2` varchar(100) DEFAULT NULL,
  `up_image3` varchar(100) DEFAULT NULL,
  `lat1` varchar(50) DEFAULT NULL,
  `lng1` varchar(50) DEFAULT NULL,
  `lat2` varchar(50) DEFAULT NULL,
  `lng2` varchar(50) DEFAULT NULL,
  `lat3` varchar(50) DEFAULT NULL,
  `lng3` varchar(50) DEFAULT NULL,
  `created` datetime DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_upload_images`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_upload_images` WRITE;
/*!40000 ALTER TABLE `msdp_upload_images` DISABLE KEYS */;
INSERT INTO `msdp_upload_images` VALUES (1,168,NULL,NULL,NULL,NULL,NULL,'73a7d94d3363e390b5d43a5016264870.jpg',NULL,NULL,'1','2',NULL,NULL,NULL,NULL,'0000-00-00 00:00:00');
/*!40000 ALTER TABLE `msdp_upload_images` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_upload_pdffiles`
--

DROP TABLE IF EXISTS `msdp_upload_pdffiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_upload_pdffiles` (
  `id` int(11) NOT NULL,
  `uid` int(11) NOT NULL,
  `unit_location` varchar(255) NOT NULL,
  `loc_all_units` varchar(300) NOT NULL,
  `cost_index` varchar(300) NOT NULL,
  `upload_copy` varchar(300) NOT NULL,
  `upload_labelled_area` varchar(300) NOT NULL,
  `upload_labelled_site_plan` varchar(255) NOT NULL,
  `upload_labelled` varchar(300) NOT NULL,
  `upload_total_built_up_area` varchar(300) NOT NULL,
  `created` varchar(25) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_upload_pdffiles`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_upload_pdffiles` WRITE;
/*!40000 ALTER TABLE `msdp_upload_pdffiles` DISABLE KEYS */;
/*!40000 ALTER TABLE `msdp_upload_pdffiles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_uploadqpr`
--

DROP TABLE IF EXISTS `msdp_uploadqpr`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_uploadqpr` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` int(11) NOT NULL,
  `Upload_QPR` varchar(300) NOT NULL,
  `installment_no` int(11) NOT NULL,
  `amount_utilization` varchar(300) NOT NULL,
  `quaterly` varchar(300) NOT NULL,
  `financial_year` varchar(300) NOT NULL,
  `created` varchar(25) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=715 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_uploadqpr`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_uploadqpr` WRITE;
/*!40000 ALTER TABLE `msdp_uploadqpr` DISABLE KEYS */;
INSERT INTO `msdp_uploadqpr` VALUES (705,36,'1529908904QPRFiles 1527670110sanction_doc_Fitness.pdf',1,'111111111111111','1','2018-2019','1529908904');
/*!40000 ALTER TABLE `msdp_uploadqpr` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_urls`
--

DROP TABLE IF EXISTS `msdp_urls`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_urls` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_urls`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_urls` WRITE;
/*!40000 ALTER TABLE `msdp_urls` DISABLE KEYS */;
INSERT INTO `msdp_urls` VALUES (1,'home');
/*!40000 ALTER TABLE `msdp_urls` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_users`
--

DROP TABLE IF EXISTS `msdp_users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(255) DEFAULT NULL,
  `email_id` varchar(255) DEFAULT NULL,
  `alternate_email_id` varchar(255) DEFAULT NULL,
  `designation` varchar(255) DEFAULT NULL,
  `nodel_officer_name` varchar(255) DEFAULT NULL,
  `gender` tinyint(4) DEFAULT NULL,
  `mobile_no` bigint(20) DEFAULT NULL,
  `password` varchar(255) DEFAULT NULL,
  `user_type` int(11) DEFAULT NULL,
  `user_rights` varchar(250) DEFAULT NULL,
  `district` varchar(250) DEFAULT NULL,
  `state` varchar(250) DEFAULT NULL,
  `status` int(11) DEFAULT NULL,
  `central` varchar(11) DEFAULT NULL,
  `created` varchar(255) DEFAULT NULL,
  `block` int(11) DEFAULT NULL,
  `last_login` varchar(255) DEFAULT NULL,
  `token` varchar(255) DEFAULT NULL,
  `pass_updated_count` varchar(50) DEFAULT NULL,
  `num_login_fail_date_time` varchar(50) DEFAULT NULL,
  `num_login_fail_count` varchar(50) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `is_first` tinyint(4) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=932 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_users`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_users` WRITE;
/*!40000 ALTER TABLE `msdp_users` DISABLE KEYS */;
INSERT INTO `msdp_users` VALUES (1,'Ministry','ministry@pmjvk.gov','ministry@pmjvk.gov','ministry','Ministry',0,8888888888,'f15983dd5026fc7672acb4dfcce3b34d27079ae8c12455cc1c6287cc6c527ab4d64dc998938f14cb02e3eb775f029a9d481c880b6be1dd98f4d346523e73f04c',3,'','0','0',1,'','2025-05-08 09:16:41',0,'2026-01-15 12:43:00 PM','','','1768893764','0','2025-01-22 10:02:51',1);
/*!40000 ALTER TABLE `msdp_users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_utilization`
--

DROP TABLE IF EXISTS `msdp_utilization`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_utilization` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `block_dist_town_id` varchar(20) NOT NULL,
  `msdp_state_id` varchar(2) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `sanctioned_no` varchar(20) NOT NULL,
  `sanctioned_date` varchar(25) NOT NULL,
  `sanction_amount` varchar(25) NOT NULL,
  `uc_amount` varchar(100) NOT NULL,
  `uc_percentage` varchar(100) NOT NULL,
  `installment_no` varchar(20) NOT NULL,
  `remark` varchar(255) NOT NULL,
  `upload_uc` varchar(255) NOT NULL,
  `created` varchar(25) NOT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_utilization`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_utilization` WRITE;
/*!40000 ALTER TABLE `msdp_utilization` DISABLE KEYS */;
INSERT INTO `msdp_utilization` VALUES (1,'134_2','9',134,'A001','01/05/2019','1000000','100000000','','1','asda','1556782093UCfilesdummy-pdf_2.pdf','1556782093',0);
/*!40000 ALTER TABLE `msdp_utilization` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdp_utilization_details`
--

DROP TABLE IF EXISTS `msdp_utilization_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdp_utilization_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(100) NOT NULL,
  `project_cost` varchar(50) NOT NULL,
  `project_wise_sanction_amount` varchar(50) NOT NULL,
  `amount_percentage` varchar(50) NOT NULL,
  `msdp_utilization_id` int(11) NOT NULL,
  `created` varchar(25) NOT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdp_utilization_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdp_utilization_details` WRITE;
/*!40000 ALTER TABLE `msdp_utilization_details` DISABLE KEYS */;
INSERT INTO `msdp_utilization_details` VALUES (1,'5','80000','100000','80',1,'1556782093',0);
/*!40000 ALTER TABLE `msdp_utilization_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `msdps_project`
--

DROP TABLE IF EXISTS `msdps_project`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `msdps_project` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(235) DEFAULT NULL,
  `name_of_project` text NOT NULL,
  `is_gap_filling` tinyint(4) NOT NULL COMMENT '1=>yes, 2=>No',
  `is_location` tinyint(4) NOT NULL,
  `is_resources` tinyint(4) NOT NULL,
  `is_cost_estimates` tinyint(4) NOT NULL,
  `is_disha` tinyint(4) NOT NULL,
  `is_proposed_structure` tinyint(4) NOT NULL,
  `is_project_complete` tinyint(4) NOT NULL,
  `is_geotagging` tinyint(4) NOT NULL,
  `is_utilization_certificate` tinyint(4) NOT NULL,
  `no_of_units` int(11) NOT NULL,
  `other_line_ministry` text DEFAULT NULL,
  `is_alternative` tinyint(4) NOT NULL,
  `address` text NOT NULL,
  `minority_population_percentage` text NOT NULL,
  `male_town_literacy_rate` text NOT NULL,
  `project_image` text NOT NULL,
  `total_population_town` text NOT NULL,
  `total_town_adult_male` text NOT NULL,
  `total_town_adult_female` text NOT NULL,
  `female_town_literacy_rate` text NOT NULL,
  `unit_cost` text DEFAULT NULL,
  `sharing_ratio` text NOT NULL,
  `state_unit_cost` text NOT NULL,
  `state_no_of_units` text NOT NULL,
  `central_share` text DEFAULT NULL,
  `is_innovative` int(11) NOT NULL,
  `is_land_available` int(11) NOT NULL,
  `state_share` text DEFAULT NULL,
  `state_share_amt` int(11) NOT NULL,
  `central_share_amt` int(11) NOT NULL,
  `total_block_female` text DEFAULT NULL,
  `block_total_boys` text DEFAULT NULL,
  `block_total_girls` text DEFAULT NULL,
  `town_total_girls` text DEFAULT NULL,
  `total_block_male` text DEFAULT NULL,
  `town_total_boys` text DEFAULT NULL,
  `ministry_unit_cost` text DEFAULT NULL,
  `ministry_central_share` text DEFAULT NULL,
  `ministry_state_share` text DEFAULT NULL,
  `ministry_no_of_unit` text DEFAULT NULL,
  `no_of_rooms` text DEFAULT NULL,
  `percentage_minority_student` text DEFAULT NULL,
  `agency_name` text NOT NULL,
  `female_district_literacy_rate` text NOT NULL,
  `male_district_literacy_rate` text NOT NULL,
  `land_ownership` text NOT NULL,
  `state_unit_location` text NOT NULL,
  `district_total_girls` text NOT NULL,
  `projects_duration` text NOT NULL,
  `state` int(11) NOT NULL,
  `project_cost` text DEFAULT NULL,
  `central` int(11) DEFAULT NULL,
  `district` int(11) NOT NULL,
  `town` int(11) NOT NULL,
  `male_literacy_rate` text DEFAULT NULL,
  `female_literacy_rate` text DEFAULT NULL,
  `project_type` int(11) NOT NULL,
  `room_capacity_hs` text DEFAULT NULL,
  `geo_tagging_coordinates` text NOT NULL,
  `other_town` text NOT NULL,
  `dpr_project_cost` text NOT NULL,
  `total_minority_population` text NOT NULL,
  `is_whether_available` text DEFAULT NULL,
  `no_of_beneficiaries` int(11) NOT NULL,
  `is_skill_proposed_affiliation` text NOT NULL,
  `capita_cost` int(11) NOT NULL,
  `total_population_block` text DEFAULT NULL,
  `male_block_literacy_rate` text DEFAULT NULL,
  `female_block_literacy_rate` text DEFAULT NULL,
  `no_of_student` text DEFAULT NULL,
  `sector` int(11) NOT NULL,
  `distance_from` text NOT NULL,
  `whether_avail` text NOT NULL,
  `no_of_rooms_edu` text NOT NULL,
  `project_submit_details` text NOT NULL,
  `no_of_wards_hos` text NOT NULL,
  `capacity_of_school` text NOT NULL,
  `block` int(11) NOT NULL,
  `total_minority_percantage` text NOT NULL,
  `cost_norms` text DEFAULT NULL,
  `navodaya_details` text NOT NULL,
  `is_central_gov` text NOT NULL,
  `total_area` text DEFAULT NULL,
  `is_navodaya` int(11) NOT NULL,
  `is_skill` int(11) NOT NULL,
  `block_total_male` int(11) NOT NULL,
  `population_upload_doc` text NOT NULL,
  `block_total_female` int(11) NOT NULL,
  `total_district_male` text DEFAULT NULL,
  `total_block_adult_male` text DEFAULT NULL,
  `total_town_female` text DEFAULT NULL,
  `total_district_population` text DEFAULT NULL,
  `total_town_male` text DEFAULT NULL,
  `total_block_adult_female` text DEFAULT NULL,
  `total_district_female` text DEFAULT NULL,
  `area` text DEFAULT NULL,
  `skill_development` varchar(11) NOT NULL,
  `total_miniority_percantage` text NOT NULL,
  `approach_road_other` text NOT NULL,
  `total_male` int(11) NOT NULL,
  `total_female` int(11) NOT NULL,
  `application_no` text NOT NULL,
  `name_of_the_line_ministry` text DEFAULT NULL,
  `uid` int(11) NOT NULL,
  `land_cost` varchar(11) NOT NULL,
  `other_block` text NOT NULL,
  `building_cost` text DEFAULT NULL,
  `compound_cost` varchar(11) NOT NULL,
  `project_dpr_doc` text NOT NULL,
  `no_of_dormitory` text DEFAULT NULL,
  `construction` int(11) NOT NULL,
  `no_of_unit_dpr` varchar(11) NOT NULL,
  `unit_location` text NOT NULL,
  `cost` text DEFAULT NULL,
  `total_land_area` text DEFAULT NULL,
  `total_built_up_area` text DEFAULT NULL,
  `total_plinth_area` text DEFAULT NULL,
  `latest_par` int(11) NOT NULL,
  `is_project_submit` int(11) NOT NULL,
  `is_state_gov` int(11) NOT NULL,
  `is_norms_followed` int(11) NOT NULL,
  `unit_cost_dpr` varchar(11) NOT NULL,
  `cost_index` text NOT NULL,
  `civil_cost` text NOT NULL,
  `water_supply_cost` text NOT NULL,
  `project_duration` text NOT NULL,
  `electrification_cost` text DEFAULT NULL,
  `approach_road` text NOT NULL,
  `status` int(11) NOT NULL,
  `other_cost` text DEFAULT NULL,
  `estimate_value` text DEFAULT NULL,
  `is_slc_approval` int(11) NOT NULL DEFAULT 2,
  `is_appendix` int(11) NOT NULL DEFAULT 2,
  `is_cost_estimate` int(11) NOT NULL DEFAULT 2,
  `no_of_trades` text DEFAULT '',
  `other_sector` text NOT NULL,
  `landscap_cost` text DEFAULT NULL,
  `is_water` tinyint(4) NOT NULL,
  `is_electricity` tinyint(4) NOT NULL,
  `is_duplication` tinyint(4) NOT NULL DEFAULT 2,
  `is_cost_estimates_sabhav` tinyint(4) NOT NULL,
  `is_approach` tinyint(4) NOT NULL,
  `is_improvement` varchar(2) NOT NULL,
  `minority_population` text NOT NULL,
  `latitude` double NOT NULL,
  `longitude` double NOT NULL,
  `is_land_availability` int(11) NOT NULL DEFAULT 2,
  `maintenance_cost` int(11) NOT NULL DEFAULT 2,
  `is_dpr` tinyint(4) NOT NULL,
  `recurring_cost` int(11) NOT NULL DEFAULT 2,
  `total_constructed_area` text DEFAULT NULL,
  `population` text NOT NULL,
  `scheme_of_the_line_ministry` int(11) NOT NULL,
  `certificate_duplication` text NOT NULL,
  `upload_labelled_area` text NOT NULL,
  `upload_floor_plans_built_up_area` text NOT NULL,
  `upload_labelled_site_plan` text NOT NULL,
  `upload_labelled` text NOT NULL,
  `upload_total_built_up_area` text NOT NULL,
  `upload_statement_carpet_area` text NOT NULL,
  `upload_appendix` text NOT NULL,
  `dis_status` int(11) NOT NULL DEFAULT -1,
  `ministry_status` int(11) NOT NULL DEFAULT -1 COMMENT '1=>Approved,2=>Reject,3=>Hold',
  `state_status` varchar(20) NOT NULL DEFAULT '-1',
  `ministry_upload_attachment` tinytext NOT NULL,
  `ministry_drop_remarks` tinytext NOT NULL,
  `ministry_unit_location` text NOT NULL,
  `district_upload_attachment` tinytext NOT NULL,
  `upload_slc_approval` text NOT NULL,
  `district_remarks` tinytext NOT NULL,
  `type` tinyint(4) NOT NULL DEFAULT 0,
  `central_status` tinyint(4) NOT NULL DEFAULT -1,
  `state_upload_attachment` tinytext NOT NULL,
  `state_drop_status` varchar(20) NOT NULL,
  `state_remarks` tinytext NOT NULL,
  `ministry_drop_status` int(11) NOT NULL DEFAULT -1,
  `dueDateSave` date NOT NULL,
  `alternative_projectid` text NOT NULL,
  `state_slssc` int(11) NOT NULL,
  `district_total_boys` int(11) NOT NULL,
  `ec_num` varchar(200) NOT NULL,
  `ap_date` varchar(25) NOT NULL,
  `line_address` varchar(100) NOT NULL,
  `city_address` varchar(100) NOT NULL,
  `village` varchar(100) NOT NULL,
  `pincode` int(11) NOT NULL,
  `ministry_slssc_subject_to_approve` text NOT NULL,
  `sc_comment` text NOT NULL,
  `created` text NOT NULL,
  `updated_on` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00' ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=204 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `msdps_project`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `msdps_project` WRITE;
/*!40000 ALTER TABLE `msdps_project` DISABLE KEYS */;
INSERT INTO `msdps_project` VALUES (3,'91342225852746','test3',2,0,0,0,0,0,0,0,0,4,'',2,'dsgdsg','45','','','','','','','45','90:10','45','4','450000',2,0,'50000',50000,450000,'','','','','','','45','450000','50000',NULL,NULL,'45','','','','','','','',9,'500000',NULL,134,0,NULL,NULL,85,'','','','500000','82523','2',0,'2',0,'','','','45',5,'45','','45','','','45',29,'','','','','45',2,2,0,'',0,'','','','','','','','','','33.98','',0,0,'','',143,'4545','','4545','4454','1534742339project_dpr_docpdf.pdf','45',2,'45','1534742339unit_locationpdf.pdf','454545','45','45','45',2,2,0,2,'454','','45','45','4','45','',1,'45','45',2,2,2,'54','','45',2,2,2,0,2,'2','3',0,0,2,2,1,2,'45','',0,'','','','','','','','',3,2,'3','1535615596ministry_upload_attachment 1.pdf','ministry drop','1534746189state_unit_locationpdf.pdf','1535615479district_upload_attachment 1.pdf','','DROP DISTRICT',1,-1,'1535615549state_upload_attachment 1.pdf','','state drop',3,'2019-04-01','',1,0,'222','20-08-2018','','','',0,'SDFSDF','','1534742346','2019-05-20 05:00:46');
/*!40000 ALTER TABLE `msdps_project` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `physical_progress_central_till_01052025`
--

DROP TABLE IF EXISTS `physical_progress_central_till_01052025`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `physical_progress_central_till_01052025` (
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `organization` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` decimal(32,0) DEFAULT NULL,
  `centralshare` decimal(37,5) DEFAULT NULL,
  `stateshare` decimal(37,5) DEFAULT NULL,
  `total_cost` decimal(37,5) DEFAULT NULL,
  `total_uc_received` decimal(32,2) DEFAULT NULL,
  `total_central_release` decimal(34,6) DEFAULT NULL,
  `total_state_release` decimal(34,6) DEFAULT NULL,
  `total_expenditure` decimal(34,6) DEFAULT NULL,
  `total_unspent_balance` decimal(35,6) DEFAULT NULL,
  `total_uc_pending` decimal(25,0) DEFAULT NULL,
  `completed_units` decimal(32,0) DEFAULT NULL,
  `droped_unit` decimal(32,0) DEFAULT NULL,
  `new_drop` decimal(15,5) DEFAULT NULL,
  `wip_units` decimal(32,0) DEFAULT NULL,
  `not_started_units` decimal(32,0) DEFAULT NULL,
  `functional_units` decimal(32,0) DEFAULT NULL,
  `not_functional_units` decimal(32,0) DEFAULT NULL,
  `total_mount_urrendered` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `physical_progress_central_till_01052025`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `physical_progress_central_till_01052025` WRITE;
/*!40000 ALTER TABLE `physical_progress_central_till_01052025` DISABLE KEYS */;
INSERT INTO `physical_progress_central_till_01052025` VALUES ('2019-20','Aligarh Muslim University',4,10099.00000,0.00000,10099.00000,3110.40,6658.500000,0.000000,3110.400000,3548.100000,NULL,0,0,NULL,2,2,NULL,NULL,0.00);
/*!40000 ALTER TABLE `physical_progress_central_till_01052025` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `physical_progress_till_01052025`
--

DROP TABLE IF EXISTS `physical_progress_till_01052025`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `physical_progress_till_01052025` (
  `state_code` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` decimal(32,0) DEFAULT NULL,
  `centralshare` decimal(37,5) DEFAULT NULL,
  `stateshare` decimal(37,5) DEFAULT NULL,
  `total_cost` decimal(37,5) DEFAULT NULL,
  `total_central_release` decimal(34,6) DEFAULT NULL,
  `total_state_release` decimal(34,6) DEFAULT NULL,
  `total_expenditure` decimal(34,6) DEFAULT NULL,
  `total_unspent_balance` decimal(35,6) DEFAULT NULL,
  `total_uc_pending` decimal(25,0) DEFAULT NULL,
  `completed_units` decimal(32,0) DEFAULT NULL,
  `droped_unit` decimal(32,0) DEFAULT NULL,
  `new_drop` decimal(15,5) DEFAULT NULL,
  `wip_units` decimal(32,0) DEFAULT NULL,
  `not_started_units` decimal(32,0) DEFAULT NULL,
  `functional_units` decimal(32,0) DEFAULT NULL,
  `not_functional_units` decimal(32,0) DEFAULT NULL,
  `total_mount_urrendered` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `physical_progress_till_01052025`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `physical_progress_till_01052025` WRITE;
/*!40000 ALTER TABLE `physical_progress_till_01052025` DISABLE KEYS */;
INSERT INTO `physical_progress_till_01052025` VALUES ('1','2015-16',19,214.08302,23.78699,237.87000,141.448500,0.000000,107.041500,34.407000,NULL,3,4,NULL,12,4,NULL,NULL,0.00);
/*!40000 ALTER TABLE `physical_progress_till_01052025` ENABLE KEYS */;
UNLOCK TABLES;

--

--
-- Table structure for table `pmjvk_central_upload_document`
--

DROP TABLE IF EXISTS `pmjvk_central_upload_document`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_central_upload_document` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `cent_id` int(11) DEFAULT NULL,
  `msdp_state_id` int(11) DEFAULT NULL,
  `financial_year` varchar(10) DEFAULT NULL,
  `annual_plan_doc` varchar(255) DEFAULT NULL,
  `perspective_plan_doc` varchar(255) DEFAULT NULL,
  `ministry_recommendation` varchar(255) DEFAULT NULL,
  `additional_document` varchar(255) DEFAULT NULL,
  `declaration_by_State` varchar(255) DEFAULT NULL,
  `letter_for_proposal_submission` varchar(255) DEFAULT NULL,
  `letter_for_recommendation` varchar(255) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=33 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_central_upload_document`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_central_upload_document` WRITE;
/*!40000 ALTER TABLE `pmjvk_central_upload_document` DISABLE KEYS */;
INSERT INTO `pmjvk_central_upload_document` VALUES (1,874,NULL,'2023-24','a326625f8898daba12c8a7720c9416cd.pdf','5fb6ac68e48546a32fc45146c40a31a5.pdf','85617484c059aa8a5967b1c53081d48f.pdf',NULL,'ab8db0eed84792aebf9432baa4279aac.pdf','0e80964ca0e89eccfe7576a473b91be5.pdf',NULL,4,874,'2024-02-06 16:13:56',874,'2024-08-07 13:02:46',NULL,1);
/*!40000 ALTER TABLE `pmjvk_central_upload_document` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_description_temp`
--

DROP TABLE IF EXISTS `pmjvk_description_temp`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_description_temp` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `Sector` varchar(255) DEFAULT NULL,
  `items` varchar(255) DEFAULT NULL,
  `subItems` varchar(255) DEFAULT NULL,
  `description` varchar(255) DEFAULT NULL,
  `fields_type` varchar(25) DEFAULT NULL,
  `OPTION` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=81 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_description_temp`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_description_temp` WRITE;
/*!40000 ALTER TABLE `pmjvk_description_temp` DISABLE KEYS */;
INSERT INTO `pmjvk_description_temp` VALUES (1,'Sanitation','Toilet','','Details of the proposed Toilet','Textbox','\r');
/*!40000 ALTER TABLE `pmjvk_description_temp` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_ec_upload_master`
--

DROP TABLE IF EXISTS `pmjvk_ec_upload_master`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_ec_upload_master` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `release_date` date DEFAULT NULL,
  `ec_document` varchar(150) DEFAULT NULL,
  `ec_number` varchar(150) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `created_by` int(11) DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=47 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_ec_upload_master`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_ec_upload_master` WRITE;
/*!40000 ALTER TABLE `pmjvk_ec_upload_master` DISABLE KEYS */;
INSERT INTO `pmjvk_ec_upload_master` VALUES (8,28,'2023-01-03','17dc377865d6c8d06634489588fa8d9f.pdf','=10+20+cmd| /C','2023-01-09 12:53:01',1,0);
/*!40000 ALTER TABLE `pmjvk_ec_upload_master` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_field_officer_projects`
--

DROP TABLE IF EXISTS `pmjvk_field_officer_projects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_field_officer_projects` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `field_officer_id` int(11) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `field_officer_id` (`field_officer_id`),
  CONSTRAINT `pmjvk_field_officer_projects_ibfk_1` FOREIGN KEY (`field_officer_id`) REFERENCES `pmjvk_field_officers` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=18 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_field_officer_projects`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_field_officer_projects` WRITE;
/*!40000 ALTER TABLE `pmjvk_field_officer_projects` DISABLE KEYS */;
INSERT INTO `pmjvk_field_officer_projects` VALUES (5,1,'KVSED20200062');
/*!40000 ALTER TABLE `pmjvk_field_officer_projects` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_field_officers`
--

DROP TABLE IF EXISTS `pmjvk_field_officers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_field_officers` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `mobile` varchar(20) NOT NULL,
  `email` varchar(100) NOT NULL,
  `designation` varchar(100) DEFAULT NULL,
  `msdp_district_id` varchar(20) DEFAULT NULL,
  `block_town_name` varchar(100) DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `created_by` int(11) DEFAULT NULL,
  `updated_by` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_field_officers`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_field_officers` WRITE;
/*!40000 ALTER TABLE `pmjvk_field_officers` DISABLE KEYS */;
INSERT INTO `pmjvk_field_officers` VALUES (1,'Test1','2222222222','test1@gmail.com','Field Officer','',NULL,'2025-10-22 14:47:25','2025-10-27 12:14:58',6,6);
/*!40000 ALTER TABLE `pmjvk_field_officers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_financial_year_documents`
--

DROP TABLE IF EXISTS `pmjvk_financial_year_documents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_financial_year_documents` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `msdp_state_id` int(11) DEFAULT NULL,
  `financial_year` varchar(10) DEFAULT NULL,
  `annual_plan_doc` varchar(255) DEFAULT NULL,
  `perspective_plan_doc` varchar(255) DEFAULT NULL,
  `media_plan` varchar(255) DEFAULT NULL,
  `slc_minutes` varchar(255) DEFAULT NULL,
  `appendix_two_cetificate` varchar(255) DEFAULT NULL,
  `proposal_submission_letter` varchar(255) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `first_submit_by` bigint(20) DEFAULT NULL,
  `first_submit_date` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `annual_version` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=61 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_financial_year_documents`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_financial_year_documents` WRITE;
/*!40000 ALTER TABLE `pmjvk_financial_year_documents` DISABLE KEYS */;
INSERT INTO `pmjvk_financial_year_documents` VALUES (1,19,'2022-23','b8ca2062e4ac1f69c9ede43f0834cde7.pdf','2be255f9ea6f0a36c6f5b53cf5ec4816.pdf','b9540d63f47294c34cda7622029c8240.pdf','c482ce2b3d7a9eaaf085c9d8663c2a89.pdf','6acff0c35e803c7cc0ca00a6becc2a14.pdf',NULL,5,37,'2022-07-26 17:08:51',NULL,NULL,NULL,NULL,NULL,1,1);
/*!40000 ALTER TABLE `pmjvk_financial_year_documents` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_legacy_permission`
--

DROP TABLE IF EXISTS `pmjvk_legacy_permission`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_legacy_permission` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `state_code` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  `project_name` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `district_id` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `block_town_name` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sector` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_type` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_sub_type` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `total_cost` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_status_id_admin` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `unit_cost` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_share` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `no_of_units_completed` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `dropped_unit` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `no_of_units_work_in_progress` varchar(30) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `no_of_units_not_started` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `exp_central_share1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_amount_refund1` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `exp_central_share2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_amount_refund2` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `exp_central_share3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_amount_refund3` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=387 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_legacy_permission`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_legacy_permission` WRITE;
/*!40000 ALTER TABLE `pmjvk_legacy_permission` DISABLE KEYS */;
INSERT INTO `pmjvk_legacy_permission` VALUES (116,'8','project_name','district_id','block_town_name','sector','project_type','project_sub_type','total_cost','ref_status_id_admin','unit_cost',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'central_rel_date1','financial_year1','state_rel1',NULL,NULL,NULL,NULL,'central_rel2','central_rel_date2',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'central_rel_date3','financial_year3',NULL,NULL,NULL,NULL,NULL,'2023-01-04 04:26:26','2023-12-18 09:41:48');
/*!40000 ALTER TABLE `pmjvk_legacy_permission` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_notification`
--

DROP TABLE IF EXISTS `pmjvk_notification`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_notification` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `notification` varchar(255) DEFAULT NULL,
  `link` varchar(255) DEFAULT NULL,
  `msdp_users_id` int(11) DEFAULT NULL,
  `is_read` tinyint(4) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `msdp_users_id` (`msdp_users_id`),
  CONSTRAINT `msdp_users_id` FOREIGN KEY (`msdp_users_id`) REFERENCES `msdp_users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=32354 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_notification`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_notification` WRITE;
/*!40000 ALTER TABLE `pmjvk_notification` DISABLE KEYS */;
INSERT INTO `pmjvk_notification` VALUES (2,'Your project Accepted by ministry@pmjvk.com',NULL,583,1,678,'2022-01-10 02:38:39',NULL,NULL);
/*!40000 ALTER TABLE `pmjvk_notification` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_pq_project_type`
--

DROP TABLE IF EXISTS `pmjvk_pq_project_type`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_pq_project_type` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pq_project_type` varchar(500) NOT NULL,
  `created_by` bigint(20) NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(4) NOT NULL DEFAULT 0 COMMENT '1=> Active, 0=>Inactive',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=29 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_pq_project_type`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_pq_project_type` WRITE;
/*!40000 ALTER TABLE `pmjvk_pq_project_type` DISABLE KEYS */;
INSERT INTO `pmjvk_pq_project_type` VALUES (1,'School Buildings',1,'2025-09-15 09:35:24',0);
/*!40000 ALTER TABLE `pmjvk_pq_project_type` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_details`
--

DROP TABLE IF EXISTS `pmjvk_project_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) DEFAULT NULL,
  `msdp_state_id` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `msdp_sector_id` int(11) DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `ref_sub_items_id` int(11) DEFAULT NULL,
  `no_of_units` int(11) DEFAULT NULL,
  `whether_new_project` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `project_name` varchar(255) DEFAULT NULL,
  `ref_location_type_id` int(11) DEFAULT NULL,
  `block_urban` tinyint(1) DEFAULT NULL COMMENT '1 for block, 2 for urban',
  `address` varchar(500) DEFAULT NULL,
  `pin` int(11) DEFAULT NULL,
  `unit_cost` decimal(15,3) DEFAULT NULL,
  `whether_land_available` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `supporting_document` varchar(255) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `ref_status_id_state` int(11) DEFAULT NULL,
  `ref_status_id_admin` int(11) DEFAULT NULL,
  `background_note_file` varchar(255) DEFAULT NULL,
  `project_justification_file` varchar(255) DEFAULT NULL,
  `cost_abstract_dpr_file` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `pmjvk_project_details_msdp_items_fk` (`msdp_items_id`),
  KEY `pmjvk_project_details_msdp_sector_fk` (`msdp_sector_id`),
  KEY `pmjvk_project_details_ref_state_fk` (`msdp_state_id`),
  KEY `pmjvk_project_details_ref_district_fk` (`msdp_district_id`),
  KEY `pmjvk_project_details_ref_status_fk` (`ref_status_id`),
  KEY `pmjvk_project_details_ref_location_type_fk` (`ref_location_type_id`),
  KEY `pmjvk_project_details_ref_sub_items_fk` (`ref_sub_items_id`),
  CONSTRAINT `pmjvk_project_details_msdp_items_fk` FOREIGN KEY (`msdp_items_id`) REFERENCES `msdp_items_1` (`id`),
  CONSTRAINT `pmjvk_project_details_msdp_sector_fk` FOREIGN KEY (`msdp_sector_id`) REFERENCES `msdp_sector` (`id`),
  CONSTRAINT `pmjvk_project_details_ref_district_fk` FOREIGN KEY (`msdp_district_id`) REFERENCES `msdp_district` (`id`),
  CONSTRAINT `pmjvk_project_details_ref_location_type_fk` FOREIGN KEY (`ref_location_type_id`) REFERENCES `ref_location_type` (`id`),
  CONSTRAINT `pmjvk_project_details_ref_state_fk` FOREIGN KEY (`msdp_state_id`) REFERENCES `msdp_state` (`id`),
  CONSTRAINT `pmjvk_project_details_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`),
  CONSTRAINT `pmjvk_project_details_ref_sub_items_fk` FOREIGN KEY (`ref_sub_items_id`) REFERENCES `ref_sub_items` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_details` DISABLE KEYS */;
/*!40000 ALTER TABLE `pmjvk_project_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_other_description`
--

DROP TABLE IF EXISTS `pmjvk_project_other_description`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_other_description` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `msdp_sector_id` int(11) DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `ref_sub_items_id` int(11) DEFAULT NULL,
  `description` varchar(500) DEFAULT NULL,
  `type` varchar(50) DEFAULT NULL,
  `table_name` varchar(100) DEFAULT NULL,
  `validation` varchar(100) DEFAULT NULL,
  `is_required` tinyint(4) DEFAULT NULL,
  `field` longtext DEFAULT NULL,
  `sequence_no` tinyint(4) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `pmjvk_project_other_description_pmjvk_items_fk` (`msdp_items_id`),
  KEY `pmjvk_project_other_description_pmjvk_sector_fk` (`msdp_sector_id`),
  KEY `pmjvk_project_other_description_ref_sub_items_fk` (`ref_sub_items_id`),
  CONSTRAINT `pmjvk_project_other_description_pmjvk_items_fk` FOREIGN KEY (`msdp_items_id`) REFERENCES `msdp_items_1` (`id`),
  CONSTRAINT `pmjvk_project_other_description_pmjvk_sector_fk` FOREIGN KEY (`msdp_sector_id`) REFERENCES `msdp_sector` (`id`),
  CONSTRAINT `pmjvk_project_other_description_ref_sub_items_fk` FOREIGN KEY (`ref_sub_items_id`) REFERENCES `ref_sub_items` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=691 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_other_description`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_other_description` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_other_description` DISABLE KEYS */;
INSERT INTO `pmjvk_project_other_description` VALUES (1,1,141,NULL,'Distance of Nearest Similar School in KM\r\n','Textbox\r',NULL,NULL,NULL,NULL,1,1,'2022-05-10 19:03:37',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_project_other_description` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_other_details`
--

DROP TABLE IF EXISTS `pmjvk_project_other_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_other_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `pmjvk_project_other_description_id` varchar(255) DEFAULT NULL,
  `other_description_title` varchar(500) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `pmjvk_project_other_details_pmjvk_uc_legacy_fk` (`pmjvk_uc_legacy_id`),
  KEY `project_other_details_pmjvk_project_unit_details_fk` (`pmjvk_project_unit_details_id`)
) ENGINE=InnoDB AUTO_INCREMENT=149967 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_other_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_other_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_other_details` DISABLE KEYS */;
INSERT INTO `pmjvk_project_other_details` VALUES (1,15161,458678,'665',NULL,'Annually 300000 doses of frozen buck semen will be  produced. At least 200000 nos of pure black bengal kids are expected to be produced per annum from 100000 nos of pregnant does. ',332,'2022-07-12 17:04:25',NULL,'2022-07-12 17:04:25',0);
/*!40000 ALTER TABLE `pmjvk_project_other_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_other_details_backup`
--

DROP TABLE IF EXISTS `pmjvk_project_other_details_backup`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_other_details_backup` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `pmjvk_project_other_description_id` varchar(255) DEFAULT NULL,
  `other_description_title` varchar(500) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `pmjvk_project_other_details_pmjvk_uc_legacy_fk` (`pmjvk_uc_legacy_id`),
  KEY `project_other_details_pmjvk_project_unit_details_fk` (`pmjvk_project_unit_details_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_other_details_backup`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_other_details_backup` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_other_details_backup` DISABLE KEYS */;
/*!40000 ALTER TABLE `pmjvk_project_other_details_backup` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_unit_comment_education`
--

DROP TABLE IF EXISTS `pmjvk_project_unit_comment_education`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_unit_comment_education` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `comment` varchar(500) DEFAULT NULL,
  `comment_type` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_unit_comment_education`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_unit_comment_education` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_unit_comment_education` DISABLE KEYS */;
INSERT INTO `pmjvk_project_unit_comment_education` VALUES (1,614073,'',NULL,848,'2023-09-29 15:18:14',848,'2023-09-29 15:18:14',0);
/*!40000 ALTER TABLE `pmjvk_project_unit_comment_education` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_unit_comment_techinical`
--

DROP TABLE IF EXISTS `pmjvk_project_unit_comment_techinical`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_unit_comment_techinical` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `comment` varchar(500) DEFAULT NULL,
  `comment_type` bigint(20) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_unit_comment_techinical`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_unit_comment_techinical` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_unit_comment_techinical` DISABLE KEYS */;
INSERT INTO `pmjvk_project_unit_comment_techinical` VALUES (1,613586,'',1,848,'2023-09-29 15:17:38',848,'2023-09-29 15:17:38',0);
/*!40000 ALTER TABLE `pmjvk_project_unit_comment_techinical` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_unit_details`
--

DROP TABLE IF EXISTS `pmjvk_project_unit_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_unit_details` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `unit_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `organization` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `project_name` varchar(1000) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_block_id` int(11) DEFAULT NULL,
  `msdp_subdistrict_id` int(11) DEFAULT NULL,
  `disctCode` int(11) DEFAULT NULL,
  `msdp_autonomous_district_councils_id` int(11) DEFAULT NULL,
  `no_of_units_completed` int(11) DEFAULT 0,
  `no_of_units_work_in_progress` int(11) DEFAULT 0,
  `no_of_units_not_started` int(11) DEFAULT 0,
  `no_of_units_functional` int(11) DEFAULT NULL,
  `no_of_units_completed_not_functional` int(11) DEFAULT NULL,
  `no_of_units_work_completed_percentage` int(11) DEFAULT NULL,
  `no_of_units_tobedropped` int(11) DEFAULT NULL,
  `state_of_work` int(11) DEFAULT NULL,
  `expected_date_of_completion` datetime DEFAULT NULL,
  `name_of_the_executing_department` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_municipal_corporations_id` int(11) DEFAULT NULL,
  `msdp_town_id` int(11) DEFAULT NULL,
  `msdp_hq_id` int(11) DEFAULT NULL,
  `block_town_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_location_type_id` int(11) DEFAULT NULL,
  `complete_address` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pin_code` int(11) DEFAULT NULL,
  `unit_cost` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_state` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_pmu` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_sc` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_moma` decimal(12,2) DEFAULT NULL,
  `Appendix_two_cetificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `slc_cetificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `additional_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `checklist_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_duration` varchar(50) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `name_dept_proposing_project` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `whether_land_available` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `land_supporting_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_dept_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `moma_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmu_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `apprisal_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_justification_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `cost_abstract_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `dpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `media_gen_plan` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `other_central_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ministry_recommendation` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `check_list_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `land_in_possession` tinyint(1) DEFAULT NULL,
  `annual_plan` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `annexure9` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `declration_certificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `submited_by` tinyint(1) DEFAULT NULL COMMENT '1=>Disct, 2=>State, 3=>Central',
  `ec_meeting_date` date DEFAULT NULL,
  `female_centric_projects` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sharing_ratio` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date1_old` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date1` date DEFAULT NULL,
  `financial_year1` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date1` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending1` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date2_old` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date2` date DEFAULT NULL,
  `financial_year2` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date2` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending2` tinyint(1) DEFAULT NULL,
  `central_rel_date3_old` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date3` date DEFAULT NULL,
  `financial_year3` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date3` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending3` tinyint(1) DEFAULT NULL,
  `central_share` decimal(10,5) DEFAULT NULL,
  `state_share` decimal(10,5) DEFAULT NULL,
  `central_rel1` decimal(10,6) DEFAULT NULL,
  `state_rel1` decimal(10,6) DEFAULT NULL,
  `exp_central_share1` decimal(10,6) DEFAULT NULL,
  `state_amount_refund1` decimal(10,2) DEFAULT NULL,
  `central_rel2` decimal(10,6) DEFAULT NULL,
  `state_rel2` decimal(10,6) DEFAULT NULL,
  `exp_central_share2` decimal(10,6) DEFAULT NULL,
  `state_amount_refund2` decimal(10,2) DEFAULT NULL,
  `central_rel3` decimal(10,6) DEFAULT NULL,
  `state_rel3` decimal(10,6) DEFAULT NULL,
  `exp_central_share3` decimal(10,6) DEFAULT NULL,
  `exp_total` decimal(10,6) DEFAULT NULL,
  `exp_state_total` decimal(10,6) DEFAULT NULL,
  `address` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `udise_code` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_release_total` decimal(10,6) DEFAULT NULL,
  `state_amount_refund3` decimal(10,2) DEFAULT NULL,
  `dropped_unit` int(11) NOT NULL,
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date1_new` date DEFAULT NULL,
  `state_rel_date2_new` date DEFAULT NULL,
  `state_rel_date3_new` date DEFAULT NULL,
  `gantt_chart` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `likely_no_beneficiaries_proposed_facility` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `likely_no_employment_generated_from_proposed_facility` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `beneficiary_detail` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `project_id` (`project_id`),
  KEY `pmjvk_uc_legacy_id` (`pmjvk_uc_legacy_id`),
  KEY `unit_id` (`unit_id`),
  CONSTRAINT `pmjvk_project_unit_details_ibfk_1` FOREIGN KEY (`pmjvk_uc_legacy_id`) REFERENCES `pmjvk_uc_legacy` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=957292 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_unit_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_unit_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_unit_details` DISABLE KEYS */;
INSERT INTO `pmjvk_project_unit_details` VALUES (1,NULL,NULL,NULL,30929,'testing ',5929,NULL,551,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,'sff',111111,2.00,2.00,NULL,NULL,NULL,NULL,'85c06ede94feb6078c58c101a1fc9b1b.pdf','fa69fa4acc4f62b109347adc55f1bb55.pdf',NULL,'12','asda',1,'3f9d702499c1ce4f70a27ba73165e317.pdf',NULL,NULL,NULL,NULL,NULL,NULL,'bf13fe91544463fd589159e1c2005cfb.pdf','0257bd4a5f7ef527566b874786a8e73c.pdf','323aad946ba50dafe0faacaf374f7921.pdf','5ef345a339c9d6386e29d9470c974e76.pdf',NULL,NULL,'88051445d15ab04970432bc4c17aff7f.pdf',1,NULL,NULL,NULL,NULL,12,'2024-06-12 17:05:23',NULL,NULL,NULL,1,2,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,0,'Infra',NULL,NULL,NULL,NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `pmjvk_project_unit_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_project_unit_details_new`
--

DROP TABLE IF EXISTS `pmjvk_project_unit_details_new`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_project_unit_details_new` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `unit_id` varchar(150) DEFAULT NULL,
  `pmjvk_uc_legacy_id` bigint(20) DEFAULT NULL,
  `project_name` varchar(255) DEFAULT NULL,
  `msdp_block_id` int(11) DEFAULT NULL,
  `msdp_subdistrict_id` int(11) DEFAULT NULL,
  `msdp_autonomous_district_councils_id` int(11) DEFAULT NULL,
  `msdp_municipal_corporations_id` int(11) DEFAULT NULL,
  `msdp_town_id` int(11) DEFAULT NULL,
  `msdp_hq_id` int(11) DEFAULT NULL,
  `block_town_name` varchar(255) DEFAULT NULL,
  `ref_location_type_id` int(11) DEFAULT NULL,
  `complete_address` varchar(500) DEFAULT NULL,
  `pin_code` int(11) DEFAULT NULL,
  `unit_cost` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_state` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_pmu` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_sc` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_moma` decimal(12,2) DEFAULT NULL,
  `Appendix_two_cetificate` varchar(255) DEFAULT NULL,
  `slc_cetificate` varchar(255) DEFAULT NULL,
  `additional_document` varchar(255) DEFAULT NULL,
  `project_duration` varchar(50) DEFAULT NULL,
  `name_dept_proposing_project` varchar(255) DEFAULT NULL,
  `whether_land_available` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `land_supporting_document` varchar(255) DEFAULT NULL,
  `state_remarks` varchar(500) DEFAULT NULL,
  `state_dept_remarks` varchar(500) DEFAULT NULL,
  `moma_remarks` varchar(500) DEFAULT NULL,
  `pmu_remarks` varchar(500) DEFAULT NULL,
  `apprisal_remarks` varchar(500) DEFAULT NULL,
  `sc_remarks` varchar(500) DEFAULT NULL,
  `project_justification_file` varchar(255) DEFAULT NULL,
  `cost_abstract_file` varchar(255) DEFAULT NULL,
  `dpr_file` varchar(255) DEFAULT NULL,
  `media_gen_plan` varchar(255) DEFAULT NULL,
  `land_in_possession` tinyint(1) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=458678 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_project_unit_details_new`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_project_unit_details_new` WRITE;
/*!40000 ALTER TABLE `pmjvk_project_unit_details_new` DISABLE KEYS */;
INSERT INTO `pmjvk_project_unit_details_new` VALUES (1,NULL,2,'Sadbhav Mandap',NULL,NULL,NULL,NULL,NULL,NULL,'Khengjoy',5,NULL,NULL,250.00,250.00,NULL,NULL,250.00,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,1,'2022-07-12 15:33:42',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_project_unit_details_new` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_proposal_scrutiny_remarks`
--

DROP TABLE IF EXISTS `pmjvk_proposal_scrutiny_remarks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_proposal_scrutiny_remarks` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_id` bigint(20) DEFAULT NULL,
  `remarks` text DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` int(11) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `proposal_scrutiny_remarks_pmjvk_uc_legacy_fk` (`pmjvk_uc_legacy_id`),
  KEY `proposal_scrutiny_remarks_pmjvk_project_unit_details_fk` (`pmjvk_project_unit_details_id`),
  KEY `proposal_scrutiny_remarks_created_by_fk` (`created_by`),
  CONSTRAINT `proposal_scrutiny_remarks_created_by_fk` FOREIGN KEY (`created_by`) REFERENCES `msdp_users` (`id`),
  CONSTRAINT `proposal_scrutiny_remarks_pmjvk_uc_legacy_fk` FOREIGN KEY (`pmjvk_uc_legacy_id`) REFERENCES `pmjvk_uc_legacy_04042025` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=31079 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_proposal_scrutiny_remarks`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_proposal_scrutiny_remarks` WRITE;
/*!40000 ALTER TABLE `pmjvk_proposal_scrutiny_remarks` DISABLE KEYS */;
INSERT INTO `pmjvk_proposal_scrutiny_remarks` VALUES (3,15198,NULL,'Recommended ',11,18,'2022-07-13 16:36:37',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_proposal_scrutiny_remarks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_quarter`
--

DROP TABLE IF EXISTS `pmjvk_quarter`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_quarter` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state` varchar(100) NOT NULL,
  `quarter` varchar(100) DEFAULT NULL,
  `quarterly_months` varchar(250) DEFAULT NULL,
  `frome_date` varchar(250) DEFAULT NULL,
  `to_date` varchar(250) DEFAULT NULL,
  `status` bigint(20) DEFAULT NULL,
  `central_frome_date` varchar(250) DEFAULT NULL,
  `central_to_date` varchar(250) DEFAULT NULL,
  `central_status` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_quarter`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_quarter` WRITE;
/*!40000 ALTER TABLE `pmjvk_quarter` DISABLE KEYS */;
INSERT INTO `pmjvk_quarter` VALUES (1,'35','Q1','January - March','2024-01-01','2024-03-31',2,'2024-05-01','2024-07-03',2,'2025-03-19 11:50:32',NULL,NULL);
/*!40000 ALTER TABLE `pmjvk_quarter` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_quarter_central`
--

DROP TABLE IF EXISTS `pmjvk_quarter_central`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_quarter_central` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `quarter_id` bigint(20) NOT NULL,
  `central_id` bigint(20) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00' ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=111 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_quarter_central`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_quarter_central` WRITE;
/*!40000 ALTER TABLE `pmjvk_quarter_central` DISABLE KEYS */;
INSERT INTO `pmjvk_quarter_central` VALUES (10,1,872,'2025-03-19 11:50:33');
/*!40000 ALTER TABLE `pmjvk_quarter_central` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_quarter_slc_setting`
--

DROP TABLE IF EXISTS `pmjvk_quarter_slc_setting`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_quarter_slc_setting` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state` bigint(20) DEFAULT NULL,
  `quarter_type` varchar(100) DEFAULT NULL,
  `quarterly_month` varchar(250) DEFAULT NULL,
  `from_date` varchar(100) DEFAULT NULL,
  `to_date` varchar(100) DEFAULT NULL,
  `quarter_status` tinyint(4) DEFAULT NULL COMMENT '0 =>Inactive,1=>Active ',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00',
  `is_deleted` tinyint(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_quarter_slc_setting`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_quarter_slc_setting` WRITE;
/*!40000 ALTER TABLE `pmjvk_quarter_slc_setting` DISABLE KEYS */;
INSERT INTO `pmjvk_quarter_slc_setting` VALUES (1,NULL,'Q1','April - June','2025-04-01','2025-06-30',0,'2025-05-13 11:57:19','2025-05-13 11:57:19',NULL);
/*!40000 ALTER TABLE `pmjvk_quarter_slc_setting` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_quarter_state`
--

DROP TABLE IF EXISTS `pmjvk_quarter_state`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_quarter_state` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `quarter_id` bigint(20) NOT NULL,
  `state_code` bigint(20) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00' ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3474 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_quarter_state`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_quarter_state` WRITE;
/*!40000 ALTER TABLE `pmjvk_quarter_state` DISABLE KEYS */;
INSERT INTO `pmjvk_quarter_state` VALUES (2448,1,35,'2024-01-11 08:51:55');
/*!40000 ALTER TABLE `pmjvk_quarter_state` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_quarter_state_slc`
--

DROP TABLE IF EXISTS `pmjvk_quarter_state_slc`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_quarter_state_slc` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `quarter_id` bigint(20) DEFAULT NULL,
  `state_code` bigint(20) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=40 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_quarter_state_slc`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_quarter_state_slc` WRITE;
/*!40000 ALTER TABLE `pmjvk_quarter_state_slc` DISABLE KEYS */;
INSERT INTO `pmjvk_quarter_state_slc` VALUES (28,2,35,'2025-05-13 11:57:12');
/*!40000 ALTER TABLE `pmjvk_quarter_state_slc` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_state_legacy`
--

DROP TABLE IF EXISTS `pmjvk_state_legacy`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_state_legacy` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `temp_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `unit_no` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_ref_no` int(11) DEFAULT NULL,
  `state_code` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_name` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `district_name` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `block_town_name` varchar(717) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ec_number` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_number` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `file_computer_number` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ec_meeting_first_date` date DEFAULT NULL,
  `sc_meeting_first_date` date DEFAULT NULL,
  `ec_meeting_second_date` date DEFAULT NULL,
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `ref_sub_items_id` int(11) DEFAULT NULL,
  `same_all_units` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `msdp_sector_id` int(11) DEFAULT NULL,
  `msdp_items_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_sub_items_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_sector_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `whether_on_wakf_land` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `wether_girls_centric` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_name` varchar(700) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sharing_ratio` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` int(11) DEFAULT NULL,
  `dropped_units_number` int(11) DEFAULT NULL,
  `unit_cost` decimal(10,2) DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `total_cost` decimal(15,5) DEFAULT NULL,
  `unit_sanctioned` int(11) DEFAULT NULL,
  `units_completed` int(11) DEFAULT NULL,
  `unit_dropped` int(11) DEFAULT NULL,
  `work_in_progress_units` int(11) DEFAULT NULL,
  `progress_work_in_completed_percent` int(11) DEFAULT NULL,
  `units_not_started` int(11) DEFAULT NULL,
  `units_functional` int(11) DEFAULT NULL,
  `total_release_central_share` decimal(15,5) DEFAULT NULL,
  `total_amount_surrendered` decimal(15,5) DEFAULT NULL,
  `total_expenditure_central_share_uc` decimal(15,5) DEFAULT NULL,
  `total_uc_pending` tinyint(1) DEFAULT NULL,
  `longitude` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `latitude` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `checker_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `approver_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `ref_status_id_state` int(11) DEFAULT NULL,
  `ref_status_id_admin` int(11) DEFAULT NULL,
  `project_justification_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `cost_abstract_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `dpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `media_gen_plan` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `other_central_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ministry_recommendation` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `approval_date` datetime DEFAULT NULL,
  `ref_status_id_project` int(11) DEFAULT NULL,
  `priority` varchar(50) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_dept_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `moma_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmu_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `line_ministry_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `technical_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `line_ministry_doc` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `technical_doc` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter1_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter2_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter3_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter4_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `Submited_by_project` int(11) DEFAULT NULL COMMENT '1=>District, 2 =>State, 3 =>Central',
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=610 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_state_legacy`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_state_legacy` WRITE;
/*!40000 ALTER TABLE `pmjvk_state_legacy` DISABLE KEYS */;
INSERT INTO `pmjvk_state_legacy` VALUES (2,'JHDW20200298',NULL,NULL,NULL,'20',329,NULL,NULL,NULL,'Dhanwar','24/PMJVK',NULL,NULL,NULL,NULL,NULL,'2019-20',349,112,NULL,14,NULL,NULL,NULL,NULL,NULL,'Lal Bajar Village Drinking Water Supply Projects 1','60:40',1,NULL,1524.19,762.10000,762.10000,1524.19000,NULL,0,0,1,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,19,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2023-12-21 17:00:32',871,'2023-12-21 17:03:00',NULL,0,NULL,NULL);
/*!40000 ALTER TABLE `pmjvk_state_legacy` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_state_legacy_project_unit_details`
--

DROP TABLE IF EXISTS `pmjvk_state_legacy_project_unit_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_state_legacy_project_unit_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `unit_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `organization` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `project_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_block_id` int(11) DEFAULT NULL,
  `msdp_subdistrict_id` int(11) DEFAULT NULL,
  `msdp_autonomous_district_councils_id` int(11) DEFAULT NULL,
  `no_of_units_completed` int(11) DEFAULT NULL,
  `no_of_units_work_in_progress` int(11) DEFAULT NULL,
  `no_of_units_not_started` int(11) DEFAULT NULL,
  `no_of_units_functional` int(11) DEFAULT NULL,
  `no_of_units_work_completed_percentage` int(11) DEFAULT NULL,
  `state_of_work` int(11) DEFAULT NULL,
  `expected_date_of_completion` datetime DEFAULT NULL,
  `name_of_the_executing_department` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_municipal_corporations_id` int(11) DEFAULT NULL,
  `msdp_town_id` int(11) DEFAULT NULL,
  `msdp_hq_id` int(11) DEFAULT NULL,
  `block_town_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_location_type_id` int(11) DEFAULT NULL,
  `complete_address` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pin_code` int(11) DEFAULT NULL,
  `unit_cost` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_state` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_pmu` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_sc` decimal(12,2) DEFAULT NULL,
  `proposed_unit_cost_by_moma` decimal(12,2) DEFAULT NULL,
  `Appendix_two_cetificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `slc_cetificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `additional_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_duration` varchar(50) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `name_dept_proposing_project` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `whether_land_available` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `land_supporting_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_dept_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `moma_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmu_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `apprisal_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_justification_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `cost_abstract_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `dpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `media_gen_plan` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `other_central_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ministry_recommendation` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `land_in_possession` tinyint(1) DEFAULT NULL,
  `annual_plan` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `annexure9` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `declration_certificate` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `created_by` bigint(20) unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `submited_by` tinyint(1) DEFAULT NULL COMMENT '1=>Disct, 2=>State, 3=>Central',
  `ec_meeting_date` date DEFAULT NULL,
  `female_centric_projects` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sharing_ratio` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date1` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year1` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date1` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending1` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_rel_date2` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year2` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date2` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending2` tinyint(1) DEFAULT NULL,
  `central_rel_date3` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year3` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_rel_date3` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_pending3` tinyint(1) DEFAULT NULL,
  `central_share` decimal(10,5) DEFAULT NULL,
  `state_share` decimal(10,2) DEFAULT NULL,
  `central_rel1` decimal(10,6) DEFAULT NULL,
  `state_rel1` decimal(10,6) DEFAULT NULL,
  `exp_central_share1` decimal(10,2) DEFAULT NULL,
  `state_amount_refund1` decimal(10,2) DEFAULT NULL,
  `central_rel2` decimal(10,6) DEFAULT NULL,
  `state_rel2` decimal(10,6) DEFAULT NULL,
  `exp_central_share2` decimal(10,2) DEFAULT NULL,
  `state_amount_refund2` decimal(10,2) DEFAULT NULL,
  `central_rel3` decimal(10,6) DEFAULT NULL,
  `state_rel3` decimal(10,6) DEFAULT NULL,
  `exp_central_share3` decimal(10,2) DEFAULT NULL,
  `exp_total` decimal(10,2) DEFAULT NULL,
  `exp_state_total` decimal(10,2) DEFAULT NULL,
  `address` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `udise_code` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_release_total` decimal(10,2) DEFAULT NULL,
  `state_amount_refund3` decimal(10,2) DEFAULT NULL,
  `dropped_unit` int(11) NOT NULL,
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2640 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_state_legacy_project_unit_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_state_legacy_project_unit_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_state_legacy_project_unit_details` DISABLE KEYS */;
INSERT INTO `pmjvk_state_legacy_project_unit_details` VALUES (2,'JHDW20200298/0001','JHDW20200298',NULL,14639,'Lal Bajar Village Drinking Water Supply Projects 1',NULL,NULL,NULL,0,1,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1524.19,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2023-12-21 17:00:32',NULL,NULL,NULL,0,NULL,NULL,NULL,NULL,'1970-01-01','','1970-01-01','0','2022-03-31','2021-22','1970-01-01',1,'1970-01-01','','1970-01-01',9,762.10000,762.10,381.050000,762.095000,381.05,0.00,381.047500,0.000000,0.00,0.00,0.000000,0.000000,0.00,NULL,NULL,NULL,NULL,NULL,0.00,0,NULL);
/*!40000 ALTER TABLE `pmjvk_state_legacy_project_unit_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_state_legacy_share_details`
--

DROP TABLE IF EXISTS `pmjvk_state_legacy_share_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_state_legacy_share_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `rand_number` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `central_exp_from_sna` decimal(15,5) DEFAULT NULL,
  `release_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `relelase_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share_government_order_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `qpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `interest_certificate_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `fund_available_sna_current_year_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `fund_available_sna_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `exp_central_share_per_uc` decimal(15,5) DEFAULT NULL,
  `sanction_order_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `computer_no` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sanction_no` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `amount_refund_state` decimal(15,5) DEFAULT NULL,
  `state_exp_from_sna` decimal(15,5) DEFAULT NULL,
  `balance_central` decimal(15,5) DEFAULT NULL,
  `balance_state` decimal(15,5) DEFAULT NULL,
  `central_share_previous_tranche` decimal(15,5) DEFAULT NULL,
  `central_state_deposited_amount` decimal(15,5) DEFAULT NULL,
  `fund_available_sna` decimal(15,5) DEFAULT NULL,
  `fund_transferred_sna` decimal(15,5) DEFAULT NULL,
  `sna_balance_report` decimal(15,5) DEFAULT NULL,
  `fund_available_sna_as_on_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `refund_transfer_from_pia` decimal(15,5) DEFAULT NULL,
  `amount_central_deposited_sna` decimal(15,5) DEFAULT NULL,
  `amount_state_deposited_sna` decimal(15,5) DEFAULT NULL,
  `amount_state_deposited_sna_previous_year` decimal(15,5) DEFAULT NULL,
  `amount_central_deposited_sna_previous_year` decimal(15,5) DEFAULT NULL,
  `uc_pending_status` tinyint(1) DEFAULT NULL COMMENT '0=>Done,1=>Pending,2=> Submitted By State,3=> Resubmitted',
  `central_share_installment_no` tinyint(4) DEFAULT NULL,
  `ministry_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=1828 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_state_legacy_share_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_state_legacy_share_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_state_legacy_share_details` DISABLE KEYS */;
INSERT INTO `pmjvk_state_legacy_share_details` VALUES (4,'JHDW20200298',14639,NULL,381.05000,NULL,'01.01.1970','',762.09500,'01.01.1970',NULL,NULL,NULL,NULL,NULL,NULL,381.05000,NULL,NULL,NULL,0.00000,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2023-12-21 17:00:32',NULL,NULL,NULL,0,NULL);
/*!40000 ALTER TABLE `pmjvk_state_legacy_share_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_state_share_released_details`
--

DROP TABLE IF EXISTS `pmjvk_state_share_released_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_state_share_released_details` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_share_legacy_id` int(11) DEFAULT NULL,
  `random_number` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `date_of_release` date DEFAULT NULL,
  `relelase_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sanction_no` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_state_deposited_amount` decimal(15,5) DEFAULT NULL,
  `state_share_government_order_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_state_share_released_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_state_share_released_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_state_share_released_details` DISABLE KEYS */;
INSERT INTO `pmjvk_state_share_released_details` VALUES (1,75849,'53640',2.00000,NULL,'09-07-2024','3',NULL,NULL,NULL,'2024-07-09 12:55:25',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_state_share_released_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_uc_legacy`
--

DROP TABLE IF EXISTS `pmjvk_uc_legacy`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_uc_legacy` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `temp_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `unit_no` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_ref_no` int(11) DEFAULT NULL,
  `state_code` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci NOT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `state_name` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `district_name` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `block_town_name` varchar(717) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ec_number` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_number` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `file_computer_number` varchar(15) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ec_meeting_first_date` date DEFAULT NULL,
  `ec_meeting_first_date_test` date DEFAULT NULL,
  `sc_meeting_first_date` date DEFAULT NULL,
  `ec_meeting_second_date` date DEFAULT NULL,
  `year_approval` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `ref_sub_items_id` int(11) DEFAULT NULL,
  `ref_pq_project_type_id` int(11) DEFAULT 0,
  `same_all_units` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `msdp_sector_id` int(11) DEFAULT NULL,
  `msdp_items_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ref_sub_items_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `msdp_sector_name` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `whether_on_wakf_land` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `wether_girls_centric` varchar(25) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `project_name` varchar(1000) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sharing_ratio` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `units_number` int(11) DEFAULT NULL,
  `dropped_units_number` int(11) DEFAULT NULL,
  `unit_cost` decimal(10,2) DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `total_cost` decimal(15,5) DEFAULT NULL,
  `unit_sanctioned` int(11) DEFAULT NULL,
  `units_completed` int(11) DEFAULT NULL,
  `unit_dropped` int(11) DEFAULT NULL,
  `work_in_progress_units` int(11) DEFAULT NULL,
  `progress_work_in_completed_percent` int(11) DEFAULT NULL,
  `units_not_started` int(11) DEFAULT NULL,
  `units_functional` int(11) DEFAULT NULL,
  `total_release_central_share` decimal(15,5) DEFAULT NULL,
  `total_amount_surrendered` decimal(15,5) DEFAULT NULL,
  `total_expenditure_central_share_uc` decimal(15,5) DEFAULT NULL,
  `total_uc_pending` tinyint(1) DEFAULT NULL,
  `longitude` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `latitude` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `checker_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `approver_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `return_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `return_date` datetime DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `ref_status_id_state` int(11) DEFAULT NULL,
  `ref_status_id_admin` int(11) DEFAULT NULL,
  `project_justification_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `cost_abstract_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `dpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `media_gen_plan` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `other_central_document` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `ministry_recommendation` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `approval_date` datetime DEFAULT NULL,
  `ref_status_id_project` int(11) DEFAULT NULL,
  `priority` varchar(50) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_dept_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `moma_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmu_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `line_ministry_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sc_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `technical_remarks` varchar(500) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `line_ministry_doc` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `technical_doc` varchar(200) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter1_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter2_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter3_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `quarter4_status` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `Submited_by_project` int(11) DEFAULT NULL COMMENT '1=>District, 2 =>State, 3 =>Central',
  `principal_type` int(11) DEFAULT NULL COMMENT '1=> Principal Approved',
  `principal_date` date DEFAULT NULL,
  `principal_remarks` text DEFAULT NULL,
  `major_initative_type` text DEFAULT NULL COMMENT '2=>72 PMO Monitored Projects,3=>BDP Projects,4=>100 Days Projects,5=>Big Ticket Projects,6=>Foundation Stone',
  `major_initative_date` datetime DEFAULT NULL,
  `major_initative_remarks` text DEFAULT NULL,
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `annual_version` int(11) DEFAULT NULL,
  `final_submit` int(11) DEFAULT NULL,
  `final_submit_date` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `project_id` (`project_id`),
  KEY `state_code` (`state_code`)
) ENGINE=InnoDB AUTO_INCREMENT=42627 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_uc_legacy`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_uc_legacy` WRITE;
/*!40000 ALTER TABLE `pmjvk_uc_legacy` DISABLE KEYS */;
INSERT INTO `pmjvk_uc_legacy` VALUES (1,'APED20140001','a',NULL,NULL,'28',504,483,'Andhra Pradesh','Y.S.R.','Rayachoti ','74',NULL,NULL,'2013-09-19',NULL,NULL,NULL,'2013-14',247,1,5,NULL,1,NULL,NULL,NULL,NULL,'No','ACRs in Upper Primary & High Schools','75:25',10,0,5.35,40.12000,13.38000,53.50000,NULL,1,0,0,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,16,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,'2023-02-01 16:51:42',NULL,NULL,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'Infra',1,NULL,NULL);
/*!40000 ALTER TABLE `pmjvk_uc_legacy` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_uc_legacy_new`
--

DROP TABLE IF EXISTS `pmjvk_uc_legacy_new`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_uc_legacy_new` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) DEFAULT NULL,
  `temp_id` varchar(150) DEFAULT NULL,
  `unit_no` varchar(45) DEFAULT NULL,
  `project_ref_no` int(11) DEFAULT NULL,
  `state_code` varchar(10) NOT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `msdp_district_id` int(11) DEFAULT NULL,
  `block_town_name` varchar(717) DEFAULT NULL,
  `ec_number` varchar(15) DEFAULT NULL,
  `sc_number` varchar(15) DEFAULT NULL,
  `file_computer_number` varchar(15) DEFAULT NULL,
  `ec_meeting_first_date` date DEFAULT NULL,
  `sc_meeting_first_date` date DEFAULT NULL,
  `ec_meeting_second_date` date DEFAULT NULL,
  `year_approval` varchar(10) DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `ref_sub_items_id` int(11) DEFAULT NULL,
  `same_all_units` tinyint(1) DEFAULT NULL COMMENT '1 for Yes, 2 for No',
  `msdp_sector_id` int(11) DEFAULT NULL,
  `whether_on_wakf_land` varchar(10) DEFAULT NULL,
  `wether_girls_centric` varchar(25) DEFAULT NULL,
  `project_name` varchar(700) DEFAULT NULL,
  `sharing_ratio` varchar(10) DEFAULT NULL,
  `units_number` int(11) DEFAULT NULL,
  `dropped_units_number` int(11) DEFAULT NULL,
  `unit_cost` decimal(10,2) DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `total_cost` decimal(15,5) DEFAULT NULL,
  `unit_sanctioned` int(11) DEFAULT NULL,
  `units_completed` int(11) DEFAULT NULL,
  `unit_dropped` int(11) DEFAULT NULL,
  `work_in_progress_units` int(11) DEFAULT NULL,
  `progress_work_in_completed_percent` int(11) DEFAULT NULL,
  `units_not_started` int(11) DEFAULT NULL,
  `units_functional` int(11) DEFAULT NULL,
  `total_release_central_share` decimal(15,5) DEFAULT NULL,
  `total_amount_surrendered` decimal(15,5) DEFAULT NULL,
  `total_expenditure_central_share_uc` decimal(15,5) DEFAULT NULL,
  `total_uc_pending` tinyint(1) DEFAULT NULL,
  `longitude` varchar(100) DEFAULT NULL,
  `latitude` varchar(100) DEFAULT NULL,
  `remarks` text DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `ref_status_id_state` int(11) DEFAULT NULL,
  `ref_status_id_admin` int(11) DEFAULT NULL,
  `dpr_file` varchar(255) DEFAULT NULL,
  `project_justification_file` varchar(255) DEFAULT NULL,
  `cost_abstract_file` varchar(255) DEFAULT NULL,
  `approval_date` datetime DEFAULT NULL,
  `ref_status_id_project` int(11) DEFAULT NULL,
  `priority` varchar(50) DEFAULT NULL,
  `state_remarks` varchar(500) DEFAULT NULL,
  `state_dept_remarks` varchar(500) DEFAULT NULL,
  `moma_remarks` varchar(500) DEFAULT NULL,
  `pmu_remarks` varchar(500) DEFAULT NULL,
  `line_ministry_remarks` varchar(500) DEFAULT NULL,
  `sc_remarks` varchar(500) DEFAULT NULL,
  `technical_remarks` varchar(500) DEFAULT NULL,
  `line_ministry_doc` varchar(200) DEFAULT NULL,
  `technical_doc` varchar(200) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `project_id_Index` (`project_id`) USING BTREE,
  KEY `pmjvk_uc_legacy_unit_no_Index` (`unit_no`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=15161 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_uc_legacy_new`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_uc_legacy_new` WRITE;
/*!40000 ALTER TABLE `pmjvk_uc_legacy_new` DISABLE KEYS */;
INSERT INTO `pmjvk_uc_legacy_new` VALUES (1,NULL,NULL,NULL,NULL,'28',471,438,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,165,NULL,NULL,13,NULL,NULL,NULL,NULL,10,NULL,NULL,NULL,NULL,250.00000,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,576,'2022-06-23 16:08:11',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_uc_legacy_new` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_uc_legacy_share_details`
--

DROP TABLE IF EXISTS `pmjvk_uc_legacy_share_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_uc_legacy_share_details` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `project_id` varchar(150) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `rand_number` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `central_exp_from_sna` decimal(15,5) DEFAULT NULL,
  `release_date` varchar(20) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `financial_year` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `relelase_date` varchar(20) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `state_share_government_order_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `uc_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `qpr_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `interest_certificate_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `fund_available_sna_current_year_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `fund_available_sna_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `exp_central_share_per_uc_old` decimal(15,5) DEFAULT NULL,
  `exp_central_share_per_uc` decimal(15,5) DEFAULT NULL,
  `sanction_order_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `computer_no` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `sanction_no` varchar(100) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `amount_refund_state` decimal(15,5) DEFAULT NULL,
  `state_exp_from_sna` decimal(15,5) DEFAULT NULL,
  `balance_central` decimal(15,5) DEFAULT NULL,
  `balance_state` decimal(15,5) DEFAULT NULL,
  `central_share_previous_tranche` decimal(15,5) DEFAULT NULL,
  `central_state_deposited_amount` decimal(15,5) DEFAULT NULL,
  `fund_available_sna` decimal(15,5) DEFAULT NULL,
  `fund_transferred_sna` decimal(15,5) DEFAULT NULL,
  `sna_balance_report` decimal(15,5) DEFAULT NULL,
  `fund_available_sna_as_on_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `opening_sna_balance` tinyint(1) DEFAULT NULL,
  `fund_available_sna_marking` decimal(15,5) DEFAULT NULL,
  `fund_available_sna_marking_date` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `fund_available_sna_marking_file` varchar(255) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `refund_transfer_from_pia` decimal(15,5) DEFAULT NULL,
  `amount_central_deposited_sna` decimal(15,5) DEFAULT NULL,
  `amount_state_deposited_sna` decimal(15,5) DEFAULT NULL,
  `amount_state_deposited_sna_previous_year` decimal(15,5) DEFAULT NULL,
  `amount_central_deposited_sna_previous_year` decimal(15,5) DEFAULT NULL,
  `any_other_amount` decimal(15,5) DEFAULT NULL,
  `uc_pending_status_old` tinyint(1) DEFAULT NULL COMMENT '0=>Done,1=>Pending,2=> Submitted By State,3=> Resubmitted',
  `uc_pending_status` tinyint(1) DEFAULT NULL,
  `central_share_installment_no` tinyint(4) DEFAULT NULL,
  `ministry_remarks` text CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  `type` varchar(10) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `pmjvk_uc_legacy_id` (`pmjvk_uc_legacy_id`),
  KEY `project_id` (`project_id`)
) ENGINE=InnoDB AUTO_INCREMENT=90195 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_uc_legacy_share_details`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_uc_legacy_share_details` WRITE;
/*!40000 ALTER TABLE `pmjvk_uc_legacy_share_details` DISABLE KEYS */;
INSERT INTO `pmjvk_uc_legacy_share_details` VALUES (1,'APED20140001',1,NULL,20.06000,NULL,'30.09.2013','2013-14',13.38000,'09.03.2016',NULL,NULL,NULL,NULL,NULL,NULL,20.06000,NULL,NULL,NULL,NULL,0.00000,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,0,1,1,NULL,1,'2023-02-01 17:11:07',NULL,NULL,NULL,0,'Infra');
/*!40000 ALTER TABLE `pmjvk_uc_legacy_share_details` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_uc_legacy_share_details_new`
--

DROP TABLE IF EXISTS `pmjvk_uc_legacy_share_details_new`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_uc_legacy_share_details_new` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `central_share` decimal(15,5) DEFAULT NULL,
  `release_date` varchar(10) DEFAULT NULL,
  `financial_year` varchar(10) DEFAULT NULL,
  `state_share` decimal(15,5) DEFAULT NULL,
  `relelase_date` varchar(10) DEFAULT NULL,
  `state_share_government_order_file` varchar(255) DEFAULT NULL,
  `uc_file` varchar(255) DEFAULT NULL,
  `qpr_file` varchar(255) DEFAULT NULL,
  `exp_central_share_per_uc` decimal(15,5) DEFAULT NULL,
  `sanction_order_file` varchar(255) DEFAULT NULL,
  `computer_no` varchar(100) DEFAULT NULL,
  `sanction_no` varchar(100) DEFAULT NULL,
  `amount_refund_state` decimal(15,5) DEFAULT NULL,
  `balance_central` decimal(15,5) DEFAULT NULL,
  `balance_state` decimal(15,5) DEFAULT NULL,
  `uc_pending_status` tinyint(1) DEFAULT NULL COMMENT '0=>Done,1=>Pending,2=> Submitted By State,3=> Resubmitted',
  `central_share_installment_no` tinyint(4) DEFAULT NULL,
  `ministry_remarks` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `pmjvk_uc_legacy_share_details_new_pmjvk_uc_legacy_new_fk` (`pmjvk_uc_legacy_id`) USING BTREE
) ENGINE=InnoDB AUTO_INCREMENT=42617 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_uc_legacy_share_details_new`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_uc_legacy_share_details_new` WRITE;
/*!40000 ALTER TABLE `pmjvk_uc_legacy_share_details_new` DISABLE KEYS */;
INSERT INTO `pmjvk_uc_legacy_share_details_new` VALUES (1,2,67.50000,'14.12.2018','2018-19',7.50000,'05.03.2021',NULL,NULL,NULL,67.50000,NULL,NULL,NULL,NULL,NULL,NULL,0,1,NULL,1,'2022-07-12 03:33:42',NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_uc_legacy_share_details_new` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_uc_reconciliation`
--

DROP TABLE IF EXISTS `pmjvk_uc_reconciliation`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_uc_reconciliation` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `rand_number` int(11) DEFAULT NULL,
  `pmjvk_uc_legacy_id` int(11) DEFAULT NULL,
  `project_id` varchar(150) DEFAULT NULL,
  `project_name` varchar(255) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `disct_code` int(11) DEFAULT NULL,
  `uc_reconcile` decimal(15,5) DEFAULT NULL,
  `reconcile_document` varchar(255) DEFAULT NULL,
  `remark` varchar(255) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` int(11) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `status` int(11) DEFAULT NULL COMMENT '1=>Draft,2=>Submitted,3=>Approved,4=>Rejected',
  `ministry_remark` varchar(255) DEFAULT NULL,
  `accept_at` datetime DEFAULT NULL,
  `reject_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=341 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_uc_reconciliation`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_uc_reconciliation` WRITE;
/*!40000 ALTER TABLE `pmjvk_uc_reconciliation` DISABLE KEYS */;
INSERT INTO `pmjvk_uc_reconciliation` VALUES (1,65634,3777,'KAHS20120016','Houses under IAY scheme',29,635,101.25000,'ebe1a7fe67e39b7e0778727e534571a8.pdf','Reconcile UC.',NULL,NULL,18,'2025-09-26 10:28:28',2,NULL,NULL,NULL,0);
/*!40000 ALTER TABLE `pmjvk_uc_reconciliation` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_up`
--

DROP TABLE IF EXISTS `pmjvk_up`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_up` (
  `ProjectID` varchar(255) DEFAULT NULL,
  `ProjectIDUnitWise` varchar(255) DEFAULT NULL,
  `SrNO` varchar(255) DEFAULT NULL,
  `Organization` varchar(255) DEFAULT NULL,
  `State` varchar(255) DEFAULT NULL,
  `District` varchar(255) DEFAULT NULL,
  `BlockTown` varchar(255) DEFAULT NULL,
  `ECNo` varchar(255) DEFAULT NULL,
  `Ecmeetingdate` varchar(255) DEFAULT NULL,
  `ApprovalYear` varchar(255) DEFAULT NULL,
  `ProjectTypes` varchar(255) DEFAULT NULL,
  `ProjectSubType` varchar(255) DEFAULT NULL,
  `Sector` varchar(255) DEFAULT NULL,
  `FemaleCentricProjects` varchar(255) DEFAULT NULL,
  `ProjectName` varchar(255) DEFAULT NULL,
  `SharingRatio` varchar(255) DEFAULT NULL,
  `RelDate1` varchar(255) DEFAULT NULL,
  `FinYear1` varchar(255) DEFAULT NULL,
  `StatRelDate1` varchar(255) DEFAULT NULL,
  `UCPending1` varchar(255) DEFAULT NULL,
  `RelDate2` varchar(255) DEFAULT NULL,
  `FinYear2` varchar(255) DEFAULT NULL,
  `StatRelDate2` varchar(255) DEFAULT NULL,
  `UCPending2` varchar(255) DEFAULT NULL,
  `StatRelDate3` varchar(255) DEFAULT NULL,
  `RelDate3` varchar(255) DEFAULT NULL,
  `FinYear3` varchar(255) DEFAULT NULL,
  `UCPending3` varchar(255) DEFAULT NULL,
  `UnitCost` varchar(255) DEFAULT NULL,
  `UnitSanc` varchar(255) DEFAULT NULL,
  `CentralShare` varchar(255) DEFAULT NULL,
  `StateShare` varchar(255) DEFAULT NULL,
  `Totalcost` varchar(255) DEFAULT NULL,
  `Rel1` varchar(255) DEFAULT NULL,
  `StatRel1` varchar(255) DEFAULT NULL,
  `Exp1` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat1` varchar(255) DEFAULT NULL,
  `Rel2` varchar(255) DEFAULT NULL,
  `StatRel2` varchar(255) DEFAULT NULL,
  `Exp2` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat2` varchar(255) DEFAULT NULL,
  `Rel3` varchar(255) DEFAULT NULL,
  `StatRel3` varchar(255) DEFAULT NULL,
  `Exp3` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat3` varchar(255) DEFAULT NULL,
  `UnitDropped` varchar(255) DEFAULT NULL,
  `UnitComp` varchar(255) DEFAULT NULL,
  `UnitWorkProg` varchar(255) DEFAULT NULL,
  `UnitNotStarted` varchar(255) DEFAULT NULL,
  `type` varchar(255) DEFAULT NULL,
  `pmjvk_uc_legacy_flag` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_flag` int(11) DEFAULT NULL,
  `pmjvk_uc_legacy_share_details_flag` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_up`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_up` WRITE;
/*!40000 ALTER TABLE `pmjvk_up` DISABLE KEYS */;
INSERT INTO `pmjvk_up` VALUES ('UPED20130538','UPED20130538',NULL,NULL,'Uttar Pradesh','Lucknow','NA','59','12.10.2012','2012-13','Non Civil works','Equipment','Education','','DLP projector in 08 Kasturba Gandhi girls school','75:25','19.11.2012','2012-13','','0','22.09.2015','2014-15','','0','','','0','9','2','8','12','4','16','6','2','6','0','6','2','6','0','0','0','0','0','0','8','0','0','Non-Infra',1,1,1);
/*!40000 ALTER TABLE `pmjvk_up` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_up_infra`
--

DROP TABLE IF EXISTS `pmjvk_up_infra`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_up_infra` (
  `ProjectID` text DEFAULT NULL,
  `ProjectIDUnitWise` text DEFAULT NULL,
  `SrNO` text DEFAULT NULL,
  `Organization` text DEFAULT NULL,
  `State` text DEFAULT NULL,
  `District` text DEFAULT NULL,
  `BlockTown` text DEFAULT NULL,
  `ECNo` text DEFAULT NULL,
  `Ecmeetingdate` text DEFAULT NULL,
  `ApprovalYear` text DEFAULT NULL,
  `ProjectTypes` text DEFAULT NULL,
  `ProjectSubType` text DEFAULT NULL,
  `Sector` text DEFAULT NULL,
  `FemaleCentricProjects` text DEFAULT NULL,
  `PROJECTNAME` text DEFAULT NULL,
  `SharingRatio` text DEFAULT NULL,
  `RelDate1` text DEFAULT NULL,
  `FinYear1` text DEFAULT NULL,
  `StatRelDate1` text DEFAULT NULL,
  `UCPending1` text DEFAULT NULL,
  `RelDate2` text DEFAULT NULL,
  `FinYear2` text DEFAULT NULL,
  `StatRelDate2` text DEFAULT NULL,
  `UCPending2` text DEFAULT NULL,
  `StatRelDate3` text DEFAULT NULL,
  `RelDate3` text DEFAULT NULL,
  `FinYear3` text DEFAULT NULL,
  `UCPending3` text DEFAULT NULL,
  `UnitCost` text DEFAULT NULL,
  `UnitSanc` text DEFAULT NULL,
  `CentralShare` text DEFAULT NULL,
  `StateShare` text DEFAULT NULL,
  `Totalcost` text DEFAULT NULL,
  `Rel1` text DEFAULT NULL,
  `StatRel1` text DEFAULT NULL,
  `Exp1` text DEFAULT NULL,
  `AmtRefundbyStat1` text DEFAULT NULL,
  `Rel2` text DEFAULT NULL,
  `StatRel2` text DEFAULT NULL,
  `Exp2` text DEFAULT NULL,
  `AmtRefundbyStat2` text DEFAULT NULL,
  `Rel3` text DEFAULT NULL,
  `StatRel3` text DEFAULT NULL,
  `Exp3` text DEFAULT NULL,
  `AmtRefundbyStat3` text DEFAULT NULL,
  `UnitDropped` text DEFAULT NULL,
  `UnitComp` text DEFAULT NULL,
  `UnitWorkProg` text DEFAULT NULL,
  `UnitNotStarted` text DEFAULT NULL,
  `type` text DEFAULT NULL,
  `pmjvk_uc_legacy_flag` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_flag` int(11) DEFAULT NULL,
  `pmjvk_uc_legacy_share_details_flag` int(11) DEFAULT NULL,
  KEY `idx_projectid` (`ProjectID`(3072)),
  KEY `idx_pmjvk_up_infra_projectid` (`ProjectID`(3072))
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_up_infra`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_up_infra` WRITE;
/*!40000 ALTER TABLE `pmjvk_up_infra` DISABLE KEYS */;
INSERT INTO `pmjvk_up_infra` VALUES ('UPWC20120213','UPWC20120213/1','','','Uttar Pradesh','Bijnor','','48','02.09.2011','2011-12','AWC','AWC','WCD','','AWCs','100:00','14.11.2011','2011-12','0','0','18.02.2014','2013-14','','0','','0','0','9','3.25','1','3.25','0','3.25','1.625','0','1.625','0','1.625','0','1.625','0','0','0','0','0','0','1','0','0','Infra',1,1,1);
/*!40000 ALTER TABLE `pmjvk_up_infra` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_user_permission`
--

DROP TABLE IF EXISTS `pmjvk_user_permission`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_user_permission` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `role_id` int(11) NOT NULL,
  `permission_id` int(11) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00' ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4585 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_user_permission`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_user_permission` WRITE;
/*!40000 ALTER TABLE `pmjvk_user_permission` DISABLE KEYS */;
INSERT INTO `pmjvk_user_permission` VALUES (116,824,4,229,'2023-01-04 04:26:26');
/*!40000 ALTER TABLE `pmjvk_user_permission` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pmjvk_west_bangal_data`
--

DROP TABLE IF EXISTS `pmjvk_west_bangal_data`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pmjvk_west_bangal_data` (
  `ProjectID` varchar(255) DEFAULT NULL,
  `ProjectIDUnitWise` varchar(255) DEFAULT NULL,
  `SrNO` varchar(255) DEFAULT NULL,
  `Organization` varchar(255) DEFAULT NULL,
  `State` varchar(255) DEFAULT NULL,
  `District` varchar(255) DEFAULT NULL,
  `BlockTown` varchar(255) DEFAULT NULL,
  `ECNo` varchar(255) DEFAULT NULL,
  `Ecmeetingdate` varchar(255) DEFAULT NULL,
  `ApprovalYear` varchar(255) DEFAULT NULL,
  `ProjectTypes` varchar(255) DEFAULT NULL,
  `ProjectSubType` varchar(255) DEFAULT NULL,
  `Sector` varchar(255) DEFAULT NULL,
  `FemaleCentricProjects` varchar(255) DEFAULT NULL,
  `ProjectName` varchar(255) DEFAULT NULL,
  `SharingRatio` varchar(255) DEFAULT NULL,
  `RelDate1` varchar(255) DEFAULT NULL,
  `FinYear1` varchar(255) DEFAULT NULL,
  `StatRelDate1` varchar(255) DEFAULT NULL,
  `UCPending1` varchar(255) DEFAULT NULL,
  `RelDate2` varchar(255) DEFAULT NULL,
  `FinYear2` varchar(255) DEFAULT NULL,
  `StatRelDate2` varchar(255) DEFAULT NULL,
  `UCPending2` varchar(255) DEFAULT NULL,
  `StatRelDate3` varchar(255) DEFAULT NULL,
  `RelDate3` varchar(255) DEFAULT NULL,
  `FinYear3` varchar(255) DEFAULT NULL,
  `UCPending3` varchar(255) DEFAULT NULL,
  `UnitCost` varchar(255) DEFAULT NULL,
  `UnitSanc` varchar(255) DEFAULT NULL,
  `CentralShare` varchar(255) DEFAULT NULL,
  `StateShare` varchar(255) DEFAULT NULL,
  `Totalcost` varchar(255) DEFAULT NULL,
  `Rel1` varchar(255) DEFAULT NULL,
  `StatRel1` varchar(255) DEFAULT NULL,
  `Exp1` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat1` varchar(255) DEFAULT NULL,
  `Rel2` varchar(255) DEFAULT NULL,
  `StatRel2` varchar(255) DEFAULT NULL,
  `Exp2` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat2` varchar(255) DEFAULT NULL,
  `Rel3` varchar(255) DEFAULT NULL,
  `StatRel3` varchar(255) DEFAULT NULL,
  `Exp3` varchar(255) DEFAULT NULL,
  `AmtRefundbyStat3` varchar(255) DEFAULT NULL,
  `UnitDropped` varchar(255) DEFAULT NULL,
  `UnitComp` varchar(255) DEFAULT NULL,
  `UnitWorkProg` varchar(255) DEFAULT NULL,
  `UnitNotStarted` varchar(255) DEFAULT NULL,
  `pmjvk_uc_legacy_flag` int(11) DEFAULT NULL,
  `pmjvk_project_unit_details_flag` int(11) DEFAULT NULL,
  `pmjvk_uc_legacy_share_details_flag` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pmjvk_west_bangal_data`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `pmjvk_west_bangal_data` WRITE;
/*!40000 ALTER TABLE `pmjvk_west_bangal_data` DISABLE KEYS */;
INSERT INTO `pmjvk_west_bangal_data` VALUES ('WBSK20143688','WBSK20143688/1','186','state ','West Bengal','COOCHBEHAR','Sitai','83','12.02.2014','2013-14','Skill Training','Training','Skill','0','Skill Training in Data Entry Operator','100:00','29.03.2014','2013-14','0','0','11.06.2014','2014-15','0','0','','','','9','0.07','30','2.1','0','2.1','0.63','0','0.63','0','0.42','0','0.42','0','0','0','0','0','0','0','','30',1,1,1);
/*!40000 ALTER TABLE `pmjvk_west_bangal_data` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_category`
--

DROP TABLE IF EXISTS `ref_category`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_category` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `category` varchar(91) DEFAULT NULL,
  `ref_status_id` int(11) DEFAULT NULL,
  `parent_category` varchar(91) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `category_type` smallint(6) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ref_category_ref_status_fk` (`ref_status_id`),
  CONSTRAINT `ref_category_ref_status_fk` FOREIGN KEY (`ref_status_id`) REFERENCES `ref_status` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_category`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_category` WRITE;
/*!40000 ALTER TABLE `ref_category` DISABLE KEYS */;
/*!40000 ALTER TABLE `ref_category` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_location_type`
--

DROP TABLE IF EXISTS `ref_location_type`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_location_type` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `type_name` varchar(80) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_location_type`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_location_type` WRITE;
/*!40000 ALTER TABLE `ref_location_type` DISABLE KEYS */;
INSERT INTO `ref_location_type` VALUES (1,'Block',1,'2022-05-09 14:47:58',NULL);
/*!40000 ALTER TABLE `ref_location_type` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_permissions`
--

DROP TABLE IF EXISTS `ref_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_permissions` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `role_id` bigint(20) NOT NULL,
  `title` varchar(191) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=261 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_permissions`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_permissions` WRITE;
/*!40000 ALTER TABLE `ref_permissions` DISABLE KEYS */;
INSERT INTO `ref_permissions` VALUES (180,1,'Annual Perspective Plan',1,NULL,NULL,'2022-11-07 10:36:58',NULL);
/*!40000 ALTER TABLE `ref_permissions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_roles`
--

DROP TABLE IF EXISTS `ref_roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_roles` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `role_name` varchar(191) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_roles`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_roles` WRITE;
/*!40000 ALTER TABLE `ref_roles` DISABLE KEYS */;
INSERT INTO `ref_roles` VALUES (1,'State',1,'2022-07-25 04:25:58',NULL,NULL,NULL);
/*!40000 ALTER TABLE `ref_roles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_status`
--

DROP TABLE IF EXISTS `ref_status`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_status` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `status_code` varchar(10) DEFAULT NULL,
  `status_name` varchar(80) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT NULL,
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_status`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_status` WRITE;
/*!40000 ALTER TABLE `ref_status` DISABLE KEYS */;
INSERT INTO `ref_status` VALUES (1,'1','Approved',1,'2022-01-03 15:26:10',NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `ref_status` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ref_sub_items`
--

DROP TABLE IF EXISTS `ref_sub_items`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `ref_sub_items` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `msdp_sector_id` int(11) DEFAULT NULL,
  `msdp_items_id` int(11) DEFAULT NULL,
  `sub_item` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `is_deleted` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=150 DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ref_sub_items`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `ref_sub_items` WRITE;
/*!40000 ALTER TABLE `ref_sub_items` DISABLE KEYS */;
INSERT INTO `ref_sub_items` VALUES (1,1,277,'ACR blocks',1,'2022-05-05 11:27:36',0);
/*!40000 ALTER TABLE `ref_sub_items` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `scholarship_inspection_action_taken`
--

DROP TABLE IF EXISTS `scholarship_inspection_action_taken`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `scholarship_inspection_action_taken` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_code` varchar(10) DEFAULT NULL,
  `district_code` varchar(10) DEFAULT NULL,
  `ref_iwr_id` int(11) DEFAULT NULL,
  `institute_id` varchar(255) DEFAULT NULL,
  `fraud_activity_detect` tinyint(4) DEFAULT NULL,
  `ino_found_fake` tinyint(4) DEFAULT NULL,
  `action_taken_ino` varchar(255) DEFAULT NULL,
  `corrupt_beneficiary` tinyint(4) DEFAULT NULL,
  `detail_of_deviation` varchar(255) DEFAULT NULL,
  `beneficiary_action_taken` varchar(255) DEFAULT NULL,
  `fir_lodged` int(11) DEFAULT NULL,
  `charge_sheets_filed` int(11) DEFAULT NULL,
  `persons_arrested` int(11) DEFAULT NULL,
  `departmental_proceed_initiated` varchar(250) DEFAULT NULL,
  `outcome_departmental_proceed` varchar(255) DEFAULT NULL,
  `amount_involved` decimal(10,2) DEFAULT NULL,
  `amount_recovered` decimal(10,2) DEFAULT NULL,
  `status` tinyint(4) DEFAULT NULL,
  `created` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `scholarship_inspection_action_taken`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `scholarship_inspection_action_taken` WRITE;
/*!40000 ALTER TABLE `scholarship_inspection_action_taken` DISABLE KEYS */;
INSERT INTO `scholarship_inspection_action_taken` VALUES (10,'9','118',50,'35030328895',1,2,NULL,2,NULL,NULL,3,6,3,'2','34',32.00,45.00,1,'2025-07-02 12:06:39');
/*!40000 ALTER TABLE `scholarship_inspection_action_taken` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `scholarship_institute_wise_report`
--

DROP TABLE IF EXISTS `scholarship_institute_wise_report`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `scholarship_institute_wise_report` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `state_code` int(11) DEFAULT NULL,
  `district_code` int(11) DEFAULT NULL,
  `institute_id` varchar(250) DEFAULT NULL,
  `institute_name` varchar(250) DEFAULT NULL,
  `institute_response` tinyint(4) DEFAULT NULL,
  `private_govt` tinyint(4) DEFAULT NULL,
  `residential_facility` tinyint(4) DEFAULT NULL,
  `udise_code` varchar(250) DEFAULT NULL,
  `udise_response` tinyint(4) DEFAULT NULL,
  `hoi_name` varchar(250) DEFAULT NULL,
  `hoi_name_response` tinyint(4) DEFAULT NULL,
  `hoi_mobile` bigint(20) DEFAULT NULL,
  `hoi_mobile_response` tinyint(4) DEFAULT NULL,
  `ino_name` varchar(250) DEFAULT NULL,
  `ino_name_response` tinyint(4) DEFAULT NULL,
  `ino_contact` bigint(20) DEFAULT NULL,
  `ino_contact_response` tinyint(4) DEFAULT NULL,
  `benef_male_21` int(11) DEFAULT NULL,
  `benef_female_21` int(11) DEFAULT NULL,
  `benef_male_22` int(11) DEFAULT NULL,
  `benef_female_22` int(11) DEFAULT NULL,
  `matched_benef_male_21` int(11) DEFAULT NULL,
  `matched_benef_female_21` int(11) DEFAULT NULL,
  `matched_benef_male_22` int(11) DEFAULT NULL,
  `matched_benef_female_22` int(11) DEFAULT NULL,
  `no_of_hostelers_21` int(11) DEFAULT NULL,
  `no_of_hostelers_22` int(11) DEFAULT NULL,
  `inspection_date` date DEFAULT NULL,
  `inspecting_officer` varchar(255) DEFAULT NULL,
  `officer_mobile` bigint(20) DEFAULT NULL,
  `designation` varchar(255) DEFAULT NULL,
  `aadhar_number` varchar(250) DEFAULT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `upload_document` varchar(255) DEFAULT NULL,
  `status` tinyint(4) DEFAULT NULL COMMENT 'Submit=>1, Draft=>2',
  `created_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=55 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `scholarship_institute_wise_report`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `scholarship_institute_wise_report` WRITE;
/*!40000 ALTER TABLE `scholarship_institute_wise_report` DISABLE KEYS */;
INSERT INTO `scholarship_institute_wise_report` VALUES (50,9,118,'35030328895','HARSHA COLLEGE  OF  NURSING',1,1,1,'C-40188',1,'prof jacintha r mariyappa',1,9483520220,1,'Jacintha Roopa Mariyappa',1,9844804674,1,5,7,0,0,2,1,3,4,2,4,'2025-06-30','ASDFDGF',43546,'SSFSDG','435467','GHGVZCHSZ',NULL,1,'2025-07-01 00:00:00');
/*!40000 ALTER TABLE `scholarship_institute_wise_report` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `scholarship_legacy_data`
--

DROP TABLE IF EXISTS `scholarship_legacy_data`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `scholarship_legacy_data` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `institute_state` varchar(500) DEFAULT NULL,
  `institute_district_name` varchar(150) DEFAULT NULL,
  `institution_id` bigint(20) DEFAULT NULL,
  `aishe_dise_code` varchar(20) DEFAULT NULL,
  `institution_name` varchar(500) DEFAULT NULL,
  `ino_name` varchar(100) DEFAULT NULL,
  `ino_mobile` varchar(15) DEFAULT NULL,
  `institute_head_name` varchar(100) DEFAULT NULL,
  `institute_head_mobile` varchar(15) DEFAULT NULL,
  `institute_address` text DEFAULT NULL,
  `inst_address_line2` text DEFAULT NULL,
  `scheme_name` varchar(100) DEFAULT NULL,
  `course_class_name` varchar(500) DEFAULT NULL,
  `application_id` varchar(20) DEFAULT NULL,
  `application_level` int(11) DEFAULT NULL,
  `application_status` varchar(10) DEFAULT NULL,
  `applicant_name` varchar(100) DEFAULT NULL,
  `gender` char(1) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `category_name` varchar(10) DEFAULT NULL,
  `hosteller` char(1) DEFAULT NULL,
  `annual_family_income` int(11) DEFAULT NULL,
  `father_name` varchar(100) DEFAULT NULL,
  `mother_name` varchar(100) DEFAULT NULL,
  `permanent_address` text DEFAULT NULL,
  `permanent_pincode` varchar(10) DEFAULT NULL,
  `mobile_no` varchar(15) DEFAULT NULL,
  `religion_name` varchar(50) DEFAULT NULL,
  `pay_amt_centre_shr` int(11) DEFAULT NULL,
  `payment_batch_id` varchar(20) DEFAULT NULL,
  `payment_status` varchar(150) DEFAULT NULL,
  `fresh_status` varchar(100) DEFAULT NULL,
  `state_name` varchar(50) DEFAULT NULL,
  `district_name` varchar(50) DEFAULT NULL,
  `bioauth_status` varchar(50) DEFAULT NULL,
  `application_level_before_bioauth` varchar(50) DEFAULT NULL,
  `academic_year` varchar(10) DEFAULT NULL,
  `state_code` varchar(10) DEFAULT NULL,
  `district_code` varchar(10) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` date DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=251076 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `scholarship_legacy_data`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `scholarship_legacy_data` WRITE;
/*!40000 ALTER TABLE `scholarship_legacy_data` DISABLE KEYS */;
INSERT INTO `scholarship_legacy_data` VALUES (1,'PUNJAB','AMRITSAR',3020408302,'03020408302','GMS MULE CHAK','YOGESH WADHAWAN','9988143844','ANURADHA ','7888389112','VILLAGE  MULECHAK,NEAR GRAIN MARKET, O/S BHAGTAN WALA GATE,AMRITSAR.','','PRE MATRIC SCHOLARSHIPS FOR MINORITY','VI','PB202122001612935',9,'STV','TAMANA KAUR','F','2010-11-03','SC','f',36000,'DHANNA SINGH','LASHMI KAUR','Amritsar','143009','9855209274','Sikh',1000,'CP00922303227336','ACCP','Fresh 202122','PUNJAB','AMRITSAR','','','2021-22','3','27',NULL,NULL,NULL,NULL,NULL);
/*!40000 ALTER TABLE `scholarship_legacy_data` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `scholarship_survey_report`
--

DROP TABLE IF EXISTS `scholarship_survey_report`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `scholarship_survey_report` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `survey_id` varchar(255) DEFAULT NULL,
  `district_code` int(11) DEFAULT NULL,
  `state_code` int(11) DEFAULT NULL,
  `institute_to_be_inspected` int(11) DEFAULT NULL,
  `institute_actually_inspected` int(11) DEFAULT NULL,
  `no_fake_institutes` int(11) DEFAULT NULL,
  `udise_suspended` tinyint(4) DEFAULT NULL COMMENT '1=> Yes, 2=>No',
  `no_fake_persons` int(11) DEFAULT NULL,
  `no_firs_lodged` int(11) DEFAULT NULL,
  `no_charge_sheets` int(11) DEFAULT NULL,
  `no_persons_arrested` int(11) DEFAULT NULL,
  `no_dept_proceedings` int(11) DEFAULT NULL,
  `proceeding_outcome` int(11) DEFAULT NULL,
  `amount_involved` decimal(15,5) DEFAULT NULL,
  `amount_recovered` decimal(15,5) DEFAULT NULL,
  `amount_refunded` decimal(15,5) DEFAULT NULL,
  `agency_name` varchar(255) DEFAULT NULL,
  `officer_name` varchar(255) DEFAULT NULL,
  `officer_mobile` bigint(20) DEFAULT NULL,
  `remark` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `is_deleted` tinyint(4) DEFAULT NULL,
  `status` int(11) DEFAULT NULL COMMENT '1=>Submit, 2=>Draft',
  `status_update` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `scholarship_survey_report`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `scholarship_survey_report` WRITE;
/*!40000 ALTER TABLE `scholarship_survey_report` DISABLE KEYS */;
INSERT INTO `scholarship_survey_report` VALUES (11,NULL,50,5,12,10,12,1,45,454,8,87,45,45,72855.00000,8224685.00000,75885.00000,'45.00000','56.00000',466666665,'test',90,'2025-06-20 11:36:21',NULL,NULL,NULL,2,NULL);
/*!40000 ALTER TABLE `scholarship_survey_report` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sessions`
--

DROP TABLE IF EXISTS `sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `sessions` (
  `id` varchar(191) DEFAULT NULL,
  `user_id` bigint(20) DEFAULT NULL,
  `ip_address` varchar(545) DEFAULT NULL,
  `user_agent` text DEFAULT NULL,
  `payload` text NOT NULL,
  `last_activity` int(11) NOT NULL,
  UNIQUE KEY `sessions_id_unique` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sessions`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `sessions` WRITE;
/*!40000 ALTER TABLE `sessions` DISABLE KEYS */;
/*!40000 ALTER TABLE `sessions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `state_brief`
--

DROP TABLE IF EXISTS `state_brief`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `state_brief` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `state_name` varchar(150) DEFAULT NULL,
  `state_code` varchar(10) DEFAULT NULL,
  `state_share_rel` decimal(15,5) DEFAULT NULL,
  `state_share_against_cent_rel` decimal(15,5) DEFAULT NULL,
  `prov_central_exp` decimal(15,5) DEFAULT NULL,
  `state_exp` decimal(15,5) DEFAULT NULL,
  `unspent_bal_state` decimal(15,5) DEFAULT NULL,
  `sna_bal` decimal(15,5) DEFAULT NULL,
  `uc_cent_share_received` decimal(15,5) DEFAULT NULL,
  `sna_updated_date` varchar(255) DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` datetime DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `is_deleted` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=32 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `state_brief`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `state_brief` WRITE;
/*!40000 ALTER TABLE `state_brief` DISABLE KEYS */;
INSERT INTO `state_brief` VALUES (1,'Andaman & Nicobar','35',NULL,0.00000,382.59000,NULL,0.00000,69.31000,NULL,'24-04-2025',1,'2023-05-30 16:27:19',848,'2026-01-21 11:08:02',NULL,0);
/*!40000 ALTER TABLE `state_brief` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `state_onepager_remarks`
--

DROP TABLE IF EXISTS `state_onepager_remarks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `state_onepager_remarks` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `state_code` varchar(10) DEFAULT NULL,
  `remarks1_content` text DEFAULT NULL,
  `remarks2_content` text DEFAULT NULL,
  `created_by` bigint(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_by` bigint(20) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=29 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `state_onepager_remarks`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `state_onepager_remarks` WRITE;
/*!40000 ALTER TABLE `state_onepager_remarks` DISABLE KEYS */;
INSERT INTO `state_onepager_remarks` VALUES (1,'12','<p> Arunachal PradeshToday031122024-11-2024</p>\r\n','<p> Arunachal PradeshToday031122024</p>\r\n',1,'2024-07-23 09:36:13',848,'2024-12-03 09:15:32',NULL);
/*!40000 ALTER TABLE `state_onepager_remarks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `statistics`
--

DROP TABLE IF EXISTS `statistics`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `statistics` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `first_name` varchar(255) DEFAULT NULL,
  `user_id` varchar(255) DEFAULT NULL,
  `when` timestamp NULL DEFAULT NULL,
  `ip_address` varchar(20) DEFAULT NULL,
  `action` varchar(50) DEFAULT NULL,
  `uri` text DEFAULT NULL,
  `updated_on` timestamp NULL DEFAULT NULL,
  `deleted_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=7839 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `statistics`
--
-- WHERE:  1 LIMIT 1

LOCK TABLES `statistics` WRITE;
/*!40000 ALTER TABLE `statistics` DISABLE KEYS */;
INSERT INTO `statistics` VALUES (12,NULL,NULL,'2023-01-20 01:21:08','192.168.121.63','Login','Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWeb',NULL,NULL);
/*!40000 ALTER TABLE `statistics` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-01-21 17:31:56
