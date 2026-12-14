'use strict';
function requireAdmin(auth) {
  return async (req, _res, next) => {
    req.admin = await auth.authenticate(req.get('Authorization'));
    next();
  };
}
module.exports = { requireAdmin };
