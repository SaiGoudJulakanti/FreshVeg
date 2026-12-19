"""URL routes for authentication and profile endpoints."""

from django.urls import path
from accounts.views import (
    AdminRecoveryResetView,
    AdminRecoveryVerifyView,
    ChangePasswordView,
    CustomerForgotPasswordView,
    CustomerResetPasswordView,
    CustomerVerifyOTPView,
    LoginView,
    ProfileView,
    RefreshTokenView,
    RegisterView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("refresh/", RefreshTokenView.as_view(), name="auth-refresh"),
    path("profile/", ProfileView.as_view(), name="auth-profile"),
    path("change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("forgot-password/", CustomerForgotPasswordView.as_view(), name="customer-forgot-password"),
    path("verify-reset-otp/", CustomerVerifyOTPView.as_view(), name="customer-verify-otp"),
    path("reset-password/", CustomerResetPasswordView.as_view(), name="customer-reset-password"),
    path("admin-recovery/verify/", AdminRecoveryVerifyView.as_view(), name="admin-recovery-verify"),
    path("admin-recovery/reset/", AdminRecoveryResetView.as_view(), name="admin-recovery-reset"),
]
