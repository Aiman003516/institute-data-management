// src/components/PermissionRoute.tsx
import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth, type AppPermissions } from '../context/AuthContext';

/**
 * A helper function to safely check for nested permission properties.
 * For example, it can check for "students.view".
 * @param permissions - The user's permissions object.
 * @param requiredPermission - A string representing the permission needed (e.g., "students.view").
 * @returns {boolean} - True if the user has the permission, otherwise false.
 */
const hasPermission = (permissions: AppPermissions | null, requiredPermission: string): boolean => {
    if (!requiredPermission) {
        return true; // No specific permission is required, so access is granted.
    }
    if (!permissions) {
        return false; // The user has no permissions object, so access is denied.
    }

    const keys = requiredPermission.split('.'); // e.g., 'students.view' becomes ['students', 'view']
    let current: any = permissions;

    // Traverse the permissions object using the keys.
    for (const key of keys) {
        if (current[key] === undefined) {
            return false; // The required permission key doesn't exist.
        }
        current = current[key];
    }
    
    // Return the boolean value of the permission.
    return typeof current === 'boolean' ? current : false;
};

interface PermissionRouteProps {
    requiredPermission: keyof AppPermissions | `${keyof AppPermissions}.${string}`;
    children?: React.ReactNode;
}

/**
 * This component guards routes based on user permissions.
 * It uses the 'useAuth' hook to get the current user's permissions.
 */
const PermissionRoute: React.FC<PermissionRouteProps> = ({ requiredPermission, children }) => {
    const { permissions, authLoading, userProfile } = useAuth();

    // While authentication status is loading, show a loading indicator.
    if (authLoading) {
        return <div className="flex justify-center items-center h-screen">Loading...</div>;
    }

    // Admins have access to everything, bypassing specific permission checks.
    if (userProfile?.role === 'Admin') {
        return children ? <>{children}</> : <Outlet />;
    }

    // For non-admins, check if they have the specific permission required for the route.
    if (!hasPermission(permissions, requiredPermission)) {
        // If the user lacks the permission, redirect them to an "Unauthorized" page.
        return <Navigate to="/unauthorized" replace />;
    }

    // If the user has permission, render the child component or the nested routes.
    return children ? <>{children}</> : <Outlet />;
};

export default PermissionRoute;