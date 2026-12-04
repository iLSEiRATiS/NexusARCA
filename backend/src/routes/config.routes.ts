import { Router } from 'express';
import { ConfigController } from '../controllers/config.controller';

const router = Router();

router.get('/', ConfigController.get);
router.put('/', ConfigController.update);
router.get('/certificates', ConfigController.downloadCertificates);
router.post('/certificates', ConfigController.uploadCertificates);

export default router;
