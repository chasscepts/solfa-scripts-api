import { Messages, StatusCodes } from '../../utils/index.js';
import { getCode } from './errorCodes.js';

export const routesErrorHandler = (req, res) => {
  res.status(StatusCodes.NOT_FOUND).json({ message: Messages.ROUTE_NOT_FOUND });
};

export const uploadSizeErrorHandler = (error, request, response, next) => {
  if (error.type === 'entity.too.large') {
    return response.status(413).json({
      message: 'Uploaded data exceeds the maximum allowed size.',
    });
  }

  next(error);
};

const errorHandler = (err, req, res, next) => {
  const code = (err && err.code) || null;
  const error = getCode(code);

  return res.status(error.statusCode).json({ message: error.message });
};

export default errorHandler;
